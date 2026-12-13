#include "board.h"
#include "ti_msp_dl_config.h"
#include "hard_i2c.h"
#include "mpu6050.h"

/* c04：写寄存器地址后重复起始，I2C中断搬运14字节。 */
volatile int gResult;
volatile uint8_t gDeviceID;
volatile MPU6050_Raw gSample;

int main(void)
{
    SYSCFG_DL_init();
    HardI2C_Init();
    uart_init();
    uart_text("c04 hardware I2C repeated START + IRQ\r\n");
    uint8_t id = 0;
    gResult = MPU6050_ReadID(&id);
    gDeviceID = id;
    if (gResult == I2C_OK) {
        uart_text("WHO_AM_I(decimal)="); uart_int(id);
        uart_text("; expected 104\r\n");
    }
    if (gResult == I2C_OK) gResult = MPU6050_Init();
    if (gResult != I2C_OK) {
        uart_text("GY-521 init failed, code="); uart_int(gResult);
        uart_text("; check wiring/AD0/pullups\r\n");
    }
    while (1) {
        if (gResult == I2C_OK) {
            MPU6050_Raw raw;
            gResult = MPU6050_ReadRaw(&raw);
            if (gResult == I2C_OK) {
                gSample = raw;
                uart_text("AX="); uart_int(raw.ax);
                uart_text(" AY="); uart_int(raw.ay);
                uart_text(" AZ="); uart_int(raw.az);
                uart_text(" GX="); uart_int(raw.gx);
                uart_text(" GY="); uart_int(raw.gy);
                uart_text(" GZ="); uart_int(raw.gz);
                uart_text("\r\n");
                DL_GPIO_togglePins(GPIO_LEDS_PORT, GPIO_LEDS_USER_LED_1_PIN);
            } else {
                uart_text("read error code="); uart_int(gResult);
                uart_text("\r\n");
            }
        }
        delay_ms(250);
        if (gResult != I2C_OK) gResult = MPU6050_Init();
    }
}
