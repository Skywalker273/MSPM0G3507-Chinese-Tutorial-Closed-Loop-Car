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

volatile uint32_t good_frames=0,frame_errors=0;
static int receive_byte(uint8_t *value)
{
    if(GPIOA->DIN31_0&BIT(11))return 0; /* 空闲高，尚无起始沿。 */
    delay_us(52); /* 半位后确认起始仍为低，抑制短毛刺。 */
    if(GPIOA->DIN31_0&BIT(11))return -1;
    uint8_t data=0;
    for(unsigned bit=0;bit<8;bit++){
        delay_us(104); /* 第一数据采样在起始后约1.5位，之后间隔一位。 */
        if(GPIOA->DIN31_0&BIT(11))data|=(uint8_t)(1U<<bit);
    }
    delay_us(104); /* 停止位中心应为高。 */
    if(!(GPIOA->DIN31_0&BIT(11)))return -1;
    *value=data;return 1;
}
int main(void)
{
    board_init();
    gpio_output(GPIOA,BIT(10),IOMUX_PINCM21,true);
    gpio_input(GPIOA,BIT(11),IOMUX_PINCM22,true);
    while(1){
        uint8_t data;int status=receive_byte(&data);
        if(status==1){good_frames++;send_byte(data);}
        else if(status<0)frame_errors++;
        /* 发送期间无法同时采接收，因此只测试单字符、间隔>=10ms。
         * 连续数据请转到硬件UART中断/DMA课程，不能靠此例承诺无丢字节。 */
    }
}
