#include "board.h"
#include "soft_i2c.h"

/* i01只做第一个可观察结果：用GPIO发送地址，看GY-521会不会ACK。 */
volatile int transaction_result;

int main(void)
{
    board_init();
    uart_init(); /* 板载XDS110串口，在电脑上看结果。 */
    SoftI2C_Init();
    while (1) {
        transaction_result = SoftI2C_Probe(0x68U); /* AD0接低时的7位地址。 */
        if (transaction_result == I2C_OK)
            uart_text("GY-521 ACK at 7-bit address 0x68\r\n");
        else {
            uart_text("GY-521 no ACK / bus error, code=");
            uart_int(transaction_result);
            uart_text("\r\n");
        }
        delay_ms(500);
    }
}
