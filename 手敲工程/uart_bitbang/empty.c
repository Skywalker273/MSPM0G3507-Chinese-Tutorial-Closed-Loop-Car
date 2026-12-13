#include "board.h"
static void bit_delay(void){delay_us(104);} /* 9600bps标称104.17us；必须用仪器检查实测。 */
static void send_byte(uint8_t value)
{
    gpio_write(GPIOA,BIT(10),false);bit_delay(); /* 起始位=0。 */
    for(unsigned bit=0;bit<8;bit++){
        gpio_write(GPIOA,BIT(10),(value&1U)!=0); /* 先发最低位。 */
        bit_delay();value>>=1;
    }
    gpio_write(GPIOA,BIT(10),true);bit_delay(); /* 停止位=1。 */
}
int main(void)
{
    board_init();gpio_output(GPIOA,BIT(10),IOMUX_PINCM21,true); /* 空闲=高。 */
    while(1){send_byte(0x55);delay_ms(500);} /* 终端应显示ASCII U。 */
}
