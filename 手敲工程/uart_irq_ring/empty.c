#include "board.h"
#define CAPACITY 64U
static volatile uint8_t ring[CAPACITY];
static volatile uint32_t head=0,tail=0;
volatile uint32_t dropped=0;
void UART0_IRQHandler(void)
{
    uint8_t value;
    while(uart_get(&value)){
        uint32_t next=(head+1U)&(CAPACITY-1U);
        if(next==tail){dropped++;continue;} /* 满：丢新数据，不能覆盖未读数据。 */
        ring[head]=value;__DMB();head=next; /* 先放数据，再公布新的head。 */
    }
    UART0->CPU_INT.ICLR=UART_CPU_INT_ICLR_RXINT_CLR; /* 清本例启用的RX标志。 */
}
int main(void)
{
    board_init();uart_init();
    /* 关闭FIFO，让每个字符触发接收，初学者先避免半满阈值/超时中断的组合。 */
    UART0->CTL0=0;UART0->LCRH=UART_LCRH_WLEN_DATABIT8;
    UART0->CPU_INT.ICLR=UART_CPU_INT_ICLR_RXINT_CLR;
    UART0->CPU_INT.IMASK=UART_CPU_INT_IMASK_RXINT_SET;
    NVIC_ClearPendingIRQ(UART0_INT_IRQn);NVIC_EnableIRQ(UART0_INT_IRQn);
    UART0->CTL0=UART_CTL0_ENABLE_ENABLE|UART_CTL0_TXE_ENABLE|UART_CTL0_RXE_ENABLE;
    while(1){
        if(tail!=head){uint8_t value=ring[tail];if(uart_try_put(value)){__DMB();tail=(tail+1U)&(CAPACITY-1U);}}
    }
}
