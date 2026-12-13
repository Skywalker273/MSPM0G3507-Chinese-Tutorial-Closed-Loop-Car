#include "mpu6050.h"
#include "board.h"

/* 这一层只讲传感器寄存器；总线究竟由GPIO还是I2C外设实现，在下面选择。 */
#ifdef MPU_HARD_I2C
#include "hard_i2c.h"
#define bus_read HardI2C_ReadRegs
#define bus_write HardI2C_WriteReg
#else
#include "soft_i2c.h"
#define bus_read SoftI2C_ReadRegs
#define bus_write SoftI2C_WriteReg
#endif

#define WHO_AM_I 0x75U
#define PWR_MGMT_1 0x6BU
#define GYRO_CONFIG 0x1BU
#define ACCEL_CONFIG 0x1CU
#define ACCEL_XOUT_H 0x3BU

static int16_t signed_pair(uint8_t high, uint8_t low)
{
    /* 先按无符号拼接位，再按二补码解释，避免有符号左移。 */
    uint16_t bits = (uint16_t)(((uint16_t)high << 8) | low);
    return (int16_t)bits;
}

int MPU6050_ReadID(uint8_t *id)
{
    if (id == 0) return -1;
    return bus_read(MPU6050_ADDRESS7, WHO_AM_I, id, 1);
}

int MPU6050_Init(void)
{
    uint8_t id = 0;
    int result = MPU6050_ReadID(&id);
    if (result != 0) return result;
    /* WHO_AM_I默认0x68；AD0影响总线地址，但不改变这个寄存器值。 */
    if (id != 0x68U) return -5;
    result = bus_write(MPU6050_ADDRESS7, PWR_MGMT_1, 0x00U); /* 唤醒。 */
    if (result != 0) return result;
    result = bus_write(MPU6050_ADDRESS7, GYRO_CONFIG, 0x00U); /* ±250°/s。 */
    if (result != 0) return result;
    result = bus_write(MPU6050_ADDRESS7, ACCEL_CONFIG, 0x00U); /* ±2g。 */
    if (result != 0) return result;
    delay_ms(10);
    return 0;
}

int MPU6050_ReadRaw(MPU6050_Raw *raw)
{
    if (raw == 0) return -1;
    uint8_t bytes[14];
    int result = bus_read(MPU6050_ADDRESS7, ACCEL_XOUT_H, bytes, 14);
    if (result != 0) return result;
    raw->ax = signed_pair(bytes[0], bytes[1]);
    raw->ay = signed_pair(bytes[2], bytes[3]);
    raw->az = signed_pair(bytes[4], bytes[5]);
    raw->temperature = signed_pair(bytes[6], bytes[7]);
    raw->gx = signed_pair(bytes[8], bytes[9]);
    raw->gy = signed_pair(bytes[10], bytes[11]);
    raw->gz = signed_pair(bytes[12], bytes[13]);
    return 0;
}
