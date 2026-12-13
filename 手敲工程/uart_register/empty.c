#include "board.h"
#include "uart0_basic.h"

/* 第一节只验证发送：0x55 是 ASCII 'U'，终端每半秒显示一个 U。 */
volatile uint32_t gSentCount;
volatile uint32_t gSendFailures;

int main(void)
{
    board_init();
    UART0_BasicInit();

    for (;;) {
        if (UART0_BasicSend(0x55U)) {
            gSentCount++;
        } else {
            gSendFailures++;
        }
        delay_ms(500);
    }
}
