#include "board.h"
/* LP-MSPM0G3507 板载蓝灯：PB22 / PINCM50，J5 出厂已接通。 */
#define LED_BLUE_PORT GPIOB
#define LED_BLUE_PIN BIT(22)
#define LED_BLUE_IOMUX IOMUX_PINCM50
int main(void)
{
    board_init();
    /* 板载蓝灯不需要额外接线或改跳帽。初始低电平使LED熄灭。
     * PA0/PA1是开漏型，不能把这个推挽输出配置直接套过去。 */
    gpio_output(LED_BLUE_PORT,LED_BLUE_PIN,LED_BLUE_IOMUX,false);
    while(1){
        gpio_write(LED_BLUE_PORT,LED_BLUE_PIN,true);  /* 高电平供电流，蓝灯亮。 */
        delay_ms(500);
        gpio_write(LED_BLUE_PORT,LED_BLUE_PIN,false); /* 低电平，蓝灯灭。 */
        delay_ms(500);
    }
}
