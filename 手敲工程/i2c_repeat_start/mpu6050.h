#ifndef LEARN_MPU6050_H
#define LEARN_MPU6050_H
#include <stdint.h>

/* GY-521 的 AD0 接低时为0x68；接高时将这里改为0x69。 */
#define MPU6050_ADDRESS7 0x68U

typedef struct {
    int16_t ax, ay, az; /* 原始加速度，默认±2g时每g为16384计数。 */
    int16_t temperature; /* 原始温度，不在本课换算。 */
    int16_t gx, gy, gz; /* 原始角速度，默认±250°/s时每°/s为131计数。 */
} MPU6050_Raw;

/* 返回0表示成功；负值表示I2C错误，-5表示ID与MPU6050不符。 */
int MPU6050_ReadID(uint8_t *id);
int MPU6050_Init(void);
int MPU6050_ReadRaw(MPU6050_Raw *raw);
#endif
