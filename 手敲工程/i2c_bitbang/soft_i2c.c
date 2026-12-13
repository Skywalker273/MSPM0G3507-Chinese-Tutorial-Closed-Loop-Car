#include "board.h"
#include "soft_i2c.h"

#define SCL BIT(2)
#define SDA BIT(3)

static void half_period(void) { delay_us(5); }

/* 开漏输出的“高”是松手，由外部上拉电阻拉到3.3 V。 */
static int release_scl_and_wait(void)
{
    gpio_release(GPIOB, SCL);
    uint32_t begin = SysTick->VAL;
    while ((GPIOB->DIN31_0 & SCL) == 0) {
        if (((begin - SysTick->VAL) & 0x00ffffffU) >= 32000U)
            return I2C_TIMEOUT;
    }
    return I2C_OK;
}

static int start_condition(void)
{
    gpio_release(GPIOB, SDA);
    int result = release_scl_and_wait();
    if (result != I2C_OK) return result;
    half_period();
    if ((GPIOB->DIN31_0 & SDA) == 0) return I2C_BUS_STUCK;
    gpio_pull_low(GPIOB, SDA); /* SCL高时SDA从高到低：START。 */
    half_period();
    gpio_pull_low(GPIOB, SCL);
    return I2C_OK;
}

static int stop_condition(void)
{
    gpio_pull_low(GPIOB, SDA);
    half_period();
    int result = release_scl_and_wait();
    if (result != I2C_OK) return result;
    half_period();
    gpio_release(GPIOB, SDA); /* SCL高时SDA从低到高：STOP。 */
    half_period();
    return I2C_OK;
}

static int write_byte(uint8_t value)
{
    for (unsigned bit = 0; bit < 8; ++bit) {
        if (value & 0x80U) gpio_release(GPIOB, SDA);
        else gpio_pull_low(GPIOB, SDA);
        half_period();
        int result = release_scl_and_wait();
        if (result != I2C_OK) return result;
        half_period();
        gpio_pull_low(GPIOB, SCL);
        value <<= 1;
    }
    gpio_release(GPIOB, SDA); /* 第9拍必须释放SDA，让从机应答。 */
    half_period();
    int result = release_scl_and_wait();
    if (result != I2C_OK) return result;
    half_period();
    bool ack = (GPIOB->DIN31_0 & SDA) == 0;
    gpio_pull_low(GPIOB, SCL);
    return ack ? I2C_OK : I2C_NACK;
}

static int read_byte(uint8_t *value, bool acknowledge)
{
    uint8_t received = 0;
    gpio_release(GPIOB, SDA); /* 读取时由传感器驱动SDA。 */
    for (unsigned bit = 0; bit < 8; ++bit) {
        half_period();
        int result = release_scl_and_wait();
        if (result != I2C_OK) return result;
        half_period();
        received = (uint8_t)((received << 1) |
                             ((GPIOB->DIN31_0 & SDA) ? 1U : 0U));
        gpio_pull_low(GPIOB, SCL);
    }
    if (acknowledge) gpio_pull_low(GPIOB, SDA); /* 后面还要读，回ACK。 */
    else gpio_release(GPIOB, SDA);             /* 最后一字节，回NACK。 */
    half_period();
    int result = release_scl_and_wait();
    if (result != I2C_OK) return result;
    half_period();
    gpio_pull_low(GPIOB, SCL);
    gpio_release(GPIOB, SDA);
    *value = received;
    return I2C_OK;
}

static int finish(int result)
{
    int stop_result = stop_condition();
    return result == I2C_OK ? stop_result : result;
}

void SoftI2C_Init(void)
{
    /* 此时board_init已开放GPIOB；DOE=0，DIN继续采样。 */
    gpio_input(GPIOB, SCL, IOMUX_PINCM15, false);
    gpio_input(GPIOB, SDA, IOMUX_PINCM16, false);
}

int SoftI2C_Probe(uint8_t address7)
{
    if (address7 > 0x7fU) return I2C_BAD_ARG;
    int result = start_condition();
    if (result == I2C_OK) result = write_byte((uint8_t)(address7 << 1));
    return finish(result);
}

int SoftI2C_WriteReg(uint8_t address7, uint8_t reg, uint8_t value)
{
    if (address7 > 0x7fU) return I2C_BAD_ARG;
    int result = start_condition();
    if (result == I2C_OK) result = write_byte((uint8_t)(address7 << 1));
    if (result == I2C_OK) result = write_byte(reg);
    if (result == I2C_OK) result = write_byte(value);
    return finish(result);
}

int SoftI2C_ReadRegs(uint8_t address7, uint8_t reg, uint8_t *data, uint8_t length)
{
    if (address7 > 0x7fU || data == 0 || length == 0) return I2C_BAD_ARG;
    int result = start_condition();
    if (result == I2C_OK) result = write_byte((uint8_t)(address7 << 1));
    if (result == I2C_OK) result = write_byte(reg);
    if (result == I2C_OK) result = start_condition(); /* 没有STOP，重复起始。 */
    if (result == I2C_OK) result = write_byte((uint8_t)((address7 << 1) | 1U));
    for (uint8_t i = 0; result == I2C_OK && i < length; ++i)
        result = read_byte(&data[i], i + 1U < length);
    return finish(result);
}
