#include "board.h"
#include "uart0_basic.h"

void UART0_BasicInit(void)
{
    /* 板载 XDS110 虚拟串口使用 UART0：PA10 为 TX，PA11 为 RX。 */
    UART0->GPRCM.RSTCTL = UART_RSTCTL_KEY_UNLOCK_W |
                            UART_RSTCTL_RESETSTKYCLR_CLR |
                            UART_RSTCTL_RESETASSERT_ASSERT;
    UART0->GPRCM.PWREN = UART_PWREN_KEY_UNLOCK_W |
                        UART_PWREN_ENABLE_ENABLE;
    delay_us(2);

    IOMUX->SECCFG.PINCM[BOARD_UART_TX_IOMUX] = IOMUX_PINCM_PC_CONNECTED |
        IOMUX_PINCM21_PF_UART0_TX;
    IOMUX->SECCFG.PINCM[BOARD_UART_RX_IOMUX] = IOMUX_PINCM_PC_CONNECTED |
        IOMUX_PINCM_INENA_ENABLE | IOMUX_PINCM22_PF_UART0_RX;
    BOARD_UART_TX_PORT->DOESET31_0 = BOARD_UART_TX_PIN;

    UART0->CTL0 = 0; /* 配波特率、帧格式前先关闭 UART。 */
    UART0->CLKSEL = UART_CLKSEL_BUSCLK_SEL_ENABLE;
    UART0->CLKDIV = 0;
    /* 32 MHz ÷ (16 × 9600) ≈ 208 + 21/64。 */
    UART0->IBRD = 208;
    UART0->FBRD = 21;
    UART0->LCRH = UART_LCRH_WLEN_DATABIT8; /* 默认无校验、1停止位。 */
    UART0->CTL0 = UART_CTL0_ENABLE_ENABLE |
                  UART_CTL0_TXE_ENABLE |
                  UART_CTL0_RXE_ENABLE |
                  UART_CTL0_FEN_ENABLE;

    /* 下一课接收前先看 STAT.RXFE；为0才读 RXDATA。
     * RXDATA 每读一次就消费一个已收到的字节，不能反复读同一个字符。 */
}

bool UART0_BasicSend(uint8_t value)
{
    uint32_t start = SysTick->VAL;
    while ((UART0->STAT & UART_STAT_TXFF_MASK) != 0U) {
        /* TXFF=1 表示发送 FIFO 已满；有界等待，避免故障时死循环。 */
        if (((start - SysTick->VAL) & 0x00ffffffU) > CPU_HZ / 10U)
            return false;
    }
    UART0->TXDATA = value; /* 只提交一个字节，起始/数据/停止位由 UART0 发出。 */
    return true;
}
