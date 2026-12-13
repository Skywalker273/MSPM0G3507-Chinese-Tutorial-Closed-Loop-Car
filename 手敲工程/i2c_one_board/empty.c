#include "board.h"
#include "soft_i2c.h"
#include "mpu6050.h"

/* i02仍用GPIO逐位做I2C；这一课开始读真实寄存器与六轴原始值。 */
volatile int transaction_result;
volatile uint8_t device_id;
volatile MPU6050_Raw sample;

int main(void)
{
    board_init();
    uart_init();
    SoftI2C_Init();
    uint8_t id = 0;
    transaction_result = MPU6050_ReadID(&id);
    device_id = id;
    if (transaction_result != 0) {
        uart_text("MPU6050 ID read failed, code="); uart_int(transaction_result);
        uart_text("\r\n");
    } else {
        uart_text("MPU6050 WHO_AM_I="); uart_int(device_id);
        uart_text(" (decimal; expected 104 = 0x68)\r\n");
    }
    transaction_result = MPU6050_Init();
    if (transaction_result != 0) {
        uart_text("MPU6050 init failed; check 3.3V/GND/SCL/SDA/AD0, code=");
        uart_int(transaction_result); uart_text("\r\n");
    }
    while (1) {
        if (transaction_result == 0) {
            MPU6050_Raw raw;
            transaction_result = MPU6050_ReadRaw(&raw);
            if (transaction_result == 0) {
                sample = raw;
                uart_text("AX="); uart_int(raw.ax);
                uart_text(" AY="); uart_int(raw.ay);
                uart_text(" AZ="); uart_int(raw.az);
                uart_text(" GX="); uart_int(raw.gx);
                uart_text(" GY="); uart_int(raw.gy);
                uart_text(" GZ="); uart_int(raw.gz);
                uart_text("\r\n");
            } else {
                uart_text("MPU6050 data read failed, code=");
                uart_int(transaction_result); uart_text("\r\n");
            }
        }
        delay_ms(250);
        if (transaction_result != 0) transaction_result = MPU6050_Init();
    }
}
