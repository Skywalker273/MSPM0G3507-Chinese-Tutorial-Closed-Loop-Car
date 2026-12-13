#include "board.h"
#include "ti_msp_dl_config.h"
#include "hard_i2c.h"
#include "mpu6050.h"

/* c03：I2C1外设产生SCL/SDA时序；CPU轮询状态与FIFO。 */
volatile int gResult;
volatile uint8_t gDeviceID;

int main(void)
{
    SYSCFG_DL_init(); /* 配好I2C1/PB2/PB3，读数来自接在总线上的GY-521。 */
    HardI2C_Init();
    uart_init();       /* PA10/PA11经板载XDS110连电脑。 */
    uart_text("c03 hardware I2C; reading GY-521 WHO_AM_I\r\n");
    while (1) {
        uint8_t id = 0;
        gResult = MPU6050_ReadID(&id);
        gDeviceID = id;
        if (gResult == I2C_OK && id == 0x68U) {
            uart_text("WHO_AM_I=104 (0x68) PASS\r\n");
            DL_GPIO_togglePins(GPIO_LEDS_PORT, GPIO_LEDS_USER_LED_1_PIN);
        } else {
            uart_text("ID read failed: code="); uart_int(gResult);
            uart_text(" id(decimal)="); uart_int(id);
            uart_text("; check wiring/AD0/pullups\r\n");
        }
        delay_ms(500);
    }
}
