#include "ti_msp_dl_config.h"
#include "hard_i2c.h"

/* c04：同一I2C外设，数据由中断搬进数组；主程序只等待完成标志。 */
#define TIMEOUT_TICKS 3200000U /* 32 MHz 时100 ms。 */
#define ERR_FLAGS (DL_I2C_INTERRUPT_CONTROLLER_NACK | \
                   DL_I2C_INTERRUPT_CONTROLLER_ARBITRATION_LOST)
#define ACTIVE_FLAGS (ERR_FLAGS | DL_I2C_INTERRUPT_CONTROLLER_TX_DONE | \
                      DL_I2C_INTERRUPT_CONTROLLER_RX_DONE | \
                      DL_I2C_INTERRUPT_CONTROLLER_RXFIFO_TRIGGER)

static volatile int transfer_done;
static volatile int transfer_error;
static uint8_t *volatile rx_buffer;
static volatile uint8_t rx_count;
static volatile uint8_t rx_length;

static void drain_rx_fifo(void)
{
    while (!DL_I2C_isControllerRXFIFOEmpty(I2C_INST)) {
        uint8_t byte = DL_I2C_receiveControllerData(I2C_INST);
        if (rx_buffer != 0 && rx_count < rx_length)
            rx_buffer[rx_count++] = byte;
    }
}

void I2C_INST_IRQHandler(void)
{
    uint32_t flags = DL_I2C_getEnabledInterruptStatus(I2C_INST, ACTIVE_FLAGS);
    if (flags & DL_I2C_INTERRUPT_CONTROLLER_NACK) {
        transfer_error = I2C_NACK;
        transfer_done = 1;
    }
    if (flags & DL_I2C_INTERRUPT_CONTROLLER_ARBITRATION_LOST) {
        transfer_error = I2C_ARBITRATION;
        transfer_done = 1;
    }
    if (flags & DL_I2C_INTERRUPT_CONTROLLER_RXFIFO_TRIGGER) drain_rx_fifo();
    if (flags & DL_I2C_INTERRUPT_CONTROLLER_RX_DONE) {
        drain_rx_fifo();
        transfer_done = 1;
    }
    if (flags & DL_I2C_INTERRUPT_CONTROLLER_TX_DONE) transfer_done = 1;
    DL_I2C_clearInterruptStatus(I2C_INST, flags);
}

static void prepare_transfer(uint8_t *buffer, uint8_t length)
{
    transfer_done = 0;
    transfer_error = I2C_OK;
    rx_buffer = buffer;
    rx_count = 0;
    rx_length = length;
    DL_I2C_clearInterruptStatus(I2C_INST, ACTIVE_FLAGS);
}

static int wait_done(void)
{
    uint32_t begin = SysTick->VAL;
    while (!transfer_done) {
        if (((begin - SysTick->VAL) & 0x00ffffffU) > TIMEOUT_TICKS)
            return I2C_TIMEOUT;
    }
    return transfer_error;
}

static int wait_idle(void)
{
    uint32_t begin = SysTick->VAL;
    while ((DL_I2C_getControllerStatus(I2C_INST) &
            (DL_I2C_CONTROLLER_STATUS_IDLE | DL_I2C_CONTROLLER_STATUS_BUSY_BUS))
           != DL_I2C_CONTROLLER_STATUS_IDLE) {
        if (((begin - SysTick->VAL) & 0x00ffffffU) > TIMEOUT_TICKS)
            return I2C_TIMEOUT;
    }
    return I2C_OK;
}

static int recover(int result)
{
    if (result != I2C_OK) {
        NVIC_DisableIRQ(I2C_INST_INT_IRQN);
        DL_I2C_resetControllerTransfer(I2C_INST);
        DL_I2C_flushControllerTXFIFO(I2C_INST);
        DL_I2C_flushControllerRXFIFO(I2C_INST);
        DL_I2C_clearInterruptStatus(I2C_INST, ACTIVE_FLAGS);
        rx_buffer = 0;
        NVIC_EnableIRQ(I2C_INST_INT_IRQN);
    }
    return result;
}

void HardI2C_Init(void)
{
    /* SYSCFG_DL_init 已配置I2C1、引脚及外设中断源。 */
    SysTick->LOAD = 0x00ffffffU;
    SysTick->VAL = 0;
    SysTick->CTRL = SysTick_CTRL_CLKSOURCE_Msk | SysTick_CTRL_ENABLE_Msk;
    NVIC_ClearPendingIRQ(I2C_INST_INT_IRQN);
    NVIC_EnableIRQ(I2C_INST_INT_IRQN);
}

int HardI2C_WriteReg(uint8_t address7, uint8_t reg, uint8_t value)
{
    if (address7 > 0x7fU) return I2C_BAD_ARG;
    int result = wait_idle();
    if (result != I2C_OK) return recover(result);
    prepare_transfer(0, 0);
    uint8_t packet[2] = {reg, value};
    DL_I2C_fillControllerTXFIFO(I2C_INST, packet, 2);
    DL_I2C_startControllerTransfer(I2C_INST, address7,
                                   DL_I2C_CONTROLLER_DIRECTION_TX, 2);
    result = wait_done();
    if (result == I2C_OK) result = wait_idle();
    return recover(result);
}

int HardI2C_ReadRegs(uint8_t address7, uint8_t reg,
                     uint8_t *data, uint8_t length)
{
    if (address7 > 0x7fU || data == 0 || length == 0) return I2C_BAD_ARG;
    int result = wait_idle();
    if (result != I2C_OK) return recover(result);

    prepare_transfer(0, 0);
    DL_I2C_fillControllerTXFIFO(I2C_INST, &reg, 1);
    /* 第一次START：发寄存器地址，不发STOP。 */
    DL_I2C_startControllerTransferAdvanced(I2C_INST, address7,
        DL_I2C_CONTROLLER_DIRECTION_TX, 1, DL_I2C_CONTROLLER_START_ENABLE,
        DL_I2C_CONTROLLER_STOP_DISABLE, DL_I2C_CONTROLLER_ACK_DISABLE);
    result = wait_done();
    if (result != I2C_OK) return recover(result);

    prepare_transfer(data, length);
    /* 第二次START就是重复起始；MCTR.ACK=0使末字节不自动ACK，随后STOP。 */
    DL_I2C_startControllerTransferAdvanced(I2C_INST, address7,
        DL_I2C_CONTROLLER_DIRECTION_RX, length, DL_I2C_CONTROLLER_START_ENABLE,
        DL_I2C_CONTROLLER_STOP_ENABLE, DL_I2C_CONTROLLER_ACK_DISABLE);
    result = wait_done();
    if (result == I2C_OK && rx_count != length) result = I2C_TIMEOUT;
    if (result == I2C_OK) result = wait_idle();
    rx_buffer = 0;
    return recover(result);
}
