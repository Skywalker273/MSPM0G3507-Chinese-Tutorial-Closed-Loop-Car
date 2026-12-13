#include "ti_msp_dl_config.h"
#include "hard_i2c.h"

/* 32 MHz CPU时钟下，100 ms对应320万计数，远小于SysTick的24位回绕。 */
#define TIMEOUT_TICKS 3200000U
#define ERR_FLAGS (DL_I2C_INTERRUPT_CONTROLLER_NACK | \
                   DL_I2C_INTERRUPT_CONTROLLER_ARBITRATION_LOST)
#define DONE_FLAGS (DL_I2C_INTERRUPT_CONTROLLER_TX_DONE | \
                    DL_I2C_INTERRUPT_CONTROLLER_RX_DONE)

static int error_from_flags(void)
{
    uint32_t flags = DL_I2C_getRawInterruptStatus(I2C_INST, ERR_FLAGS);
    if (flags & DL_I2C_INTERRUPT_CONTROLLER_NACK) return I2C_NACK;
    if (flags & DL_I2C_INTERRUPT_CONTROLLER_ARBITRATION_LOST)
        return I2C_ARBITRATION;
    return I2C_OK;
}

static int wait_ready(void)
{
    uint32_t begin = SysTick->VAL;
    while ((DL_I2C_getControllerStatus(I2C_INST) &
            (DL_I2C_CONTROLLER_STATUS_IDLE | DL_I2C_CONTROLLER_STATUS_BUSY_BUS))
           != DL_I2C_CONTROLLER_STATUS_IDLE) {
        int error = error_from_flags();
        if (error != I2C_OK) return error;
        if (((begin - SysTick->VAL) & 0x00ffffffU) > TIMEOUT_TICKS)
            return I2C_TIMEOUT;
    }
    return I2C_OK;
}

static int wait_flag(uint32_t wanted)
{
    uint32_t begin = SysTick->VAL;
    while (!DL_I2C_getRawInterruptStatus(I2C_INST, wanted)) {
        int error = error_from_flags();
        if (error != I2C_OK) return error;
        if (((begin - SysTick->VAL) & 0x00ffffffU) > TIMEOUT_TICKS)
            return I2C_TIMEOUT;
    }
    return I2C_OK;
}

static void clear_transfer(void)
{
    DL_I2C_clearInterruptStatus(I2C_INST, ERR_FLAGS | DONE_FLAGS);
    DL_I2C_flushControllerTXFIFO(I2C_INST);
    DL_I2C_flushControllerRXFIFO(I2C_INST);
}

static int recover(int result)
{
    if (result != I2C_OK) {
        DL_I2C_resetControllerTransfer(I2C_INST);
        clear_transfer();
    }
    return result;
}

void HardI2C_Init(void)
{
    /* SYSCFG_DL_init 已配置I2C1、PB2/PB3和100kHz时序。 */
    SysTick->LOAD = 0x00ffffffU;
    SysTick->VAL = 0;
    SysTick->CTRL = SysTick_CTRL_CLKSOURCE_Msk | SysTick_CTRL_ENABLE_Msk;
}

int HardI2C_WriteReg(uint8_t address7, uint8_t reg, uint8_t value)
{
    if (address7 > 0x7fU) return I2C_BAD_ARG;
    int result = wait_ready();
    if (result != I2C_OK) return recover(result);
    clear_transfer();
    uint8_t packet[2] = {reg, value};
    DL_I2C_fillControllerTXFIFO(I2C_INST, packet, 2);
    DL_I2C_startControllerTransfer(I2C_INST, address7,
                                   DL_I2C_CONTROLLER_DIRECTION_TX, 2);
    result = wait_flag(DL_I2C_INTERRUPT_CONTROLLER_TX_DONE);
    if (result == I2C_OK) result = wait_ready();
    return recover(result);
}

int HardI2C_ReadRegs(uint8_t address7, uint8_t reg,
                     uint8_t *data, uint8_t length)
{
    if (address7 > 0x7fU || data == 0 || length == 0) return I2C_BAD_ARG;
    int result = wait_ready();
    if (result != I2C_OK) return recover(result);
    clear_transfer();
    /* 先写寄存器地址。这一阶段不发STOP，保持总线控制权。 */
    DL_I2C_fillControllerTXFIFO(I2C_INST, &reg, 1);
    DL_I2C_startControllerTransferAdvanced(I2C_INST, address7,
        DL_I2C_CONTROLLER_DIRECTION_TX, 1, DL_I2C_CONTROLLER_START_ENABLE,
        DL_I2C_CONTROLLER_STOP_DISABLE, DL_I2C_CONTROLLER_ACK_DISABLE);
    result = wait_flag(DL_I2C_INTERRUPT_CONTROLLER_TX_DONE);
    if (result != I2C_OK) return recover(result);
    DL_I2C_clearInterruptStatus(I2C_INST, DL_I2C_INTERRUPT_CONTROLLER_TX_DONE);
    /* 再重复起始并改成读。控制器在最后一字节后发送NACK和STOP。 */
    /* MCTR.ACK=0：按TRM，最后收到的字节不自动ACK，随后发STOP。 */
    DL_I2C_startControllerTransferAdvanced(I2C_INST, address7,
        DL_I2C_CONTROLLER_DIRECTION_RX, length, DL_I2C_CONTROLLER_START_ENABLE,
        DL_I2C_CONTROLLER_STOP_ENABLE, DL_I2C_CONTROLLER_ACK_DISABLE);
    uint8_t count = 0;
    uint32_t begin = SysTick->VAL;
    while (count < length) {
        while (!DL_I2C_isControllerRXFIFOEmpty(I2C_INST) && count < length)
            data[count++] = DL_I2C_receiveControllerData(I2C_INST);
        result = error_from_flags();
        if (result != I2C_OK) return recover(result);
        if (((begin - SysTick->VAL) & 0x00ffffffU) > TIMEOUT_TICKS)
            return recover(I2C_TIMEOUT);
    }
    result = wait_flag(DL_I2C_INTERRUPT_CONTROLLER_RX_DONE);
    if (result == I2C_OK) result = wait_ready();
    return recover(result);
}
