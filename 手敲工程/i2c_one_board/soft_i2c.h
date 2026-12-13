#ifndef LEARN_SOFT_I2C_H
#define LEARN_SOFT_I2C_H

#include <stdint.h>

/* 0=成功；负数分别表示参数错误、总线被拉住、时钟超时、没有收到ACK。 */
enum {
    I2C_OK = 0, I2C_BAD_ARG = -1, I2C_BUS_STUCK = -2,
    I2C_TIMEOUT = -3, I2C_NACK = -4
};

void SoftI2C_Init(void);
int SoftI2C_Probe(uint8_t address7);
int SoftI2C_WriteReg(uint8_t address7, uint8_t reg, uint8_t value);
int SoftI2C_ReadRegs(uint8_t address7, uint8_t reg, uint8_t *data, uint8_t length);

#endif
