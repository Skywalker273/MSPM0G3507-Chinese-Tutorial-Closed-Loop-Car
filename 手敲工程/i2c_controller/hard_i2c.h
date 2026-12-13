#ifndef LEARN_HARD_I2C_H
#define LEARN_HARD_I2C_H
#include <stdint.h>

/* 0=成功；负值依次表示参数、总线忙/超时、NACK或仲裁错误。 */
enum {
    I2C_OK = 0, I2C_BAD_ARG = -1, I2C_TIMEOUT = -3,
    I2C_NACK = -4, I2C_ARBITRATION = -6
};

void HardI2C_Init(void);
int HardI2C_WriteReg(uint8_t address7, uint8_t reg, uint8_t value);
int HardI2C_ReadRegs(uint8_t address7, uint8_t reg, uint8_t *data, uint8_t length);
#endif
