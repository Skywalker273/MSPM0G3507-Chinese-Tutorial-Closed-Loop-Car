/* UART 第二节：先回显一个字节，再读出板载 S2 按键的真实状态。
 * 这是本教程编写的教学代码。UART0 通过 LP-MSPM0G3507 板载 XDS110
 * 虚拟串口连接电脑；程序使用公共/board.c 中已学过的 9600 8N1 驱动。
 */
#include "board.h"

#define S2_PORT GPIOB
#define S2_PIN BIT(21)
#define S2_PINCM IOMUX_PINCM49

/* 在 CCS 的 Expressions 窗口可以观察这些变量；数值来自真实收发。 */
volatile uint8_t gLastReceived = 0;
volatile uint8_t gButtonPressed = 0;
volatile uint32_t gQueryCount = 0;
volatile uint32_t gTxTimeoutCount = 0;

/* S2 接 PB21，按下接地；内部上拉使松开时读到 1。 */
static bool button_pressed(void)
{
    return (S2_PORT->DIN31_0 & S2_PIN) == 0U;
}

/* 公共驱动的 uart_put 有等待上限。发送超时会留在调试变量中。 */
static void send_char(char ch)
{
    if (!uart_put((uint8_t)ch)) gTxTimeoutCount++;
}

static void send_text(const char *text)
{
    while (*text) send_char(*text++);
}

/* 十进制显示查询次数，避免把整数的二进制字节当成可见数字。 */
static void send_uint32(uint32_t value)
{
    char reversed[10];
    unsigned count = 0;
    do {
        reversed[count++] = (char)('0' + value % 10U);
        value /= 10U;
    } while (value != 0U);
    while (count != 0U) send_char(reversed[--count]);
}

static void reply_button_state(void)
{
    /* 查询次数达到 uint32_t 上限后保持不变，不回绕成 0。 */
    if (gQueryCount != UINT32_MAX) gQueryCount++;
    gButtonPressed = button_pressed() ? 1U : 0U;
    send_text("\r\nKEY=");
    send_text(gButtonPressed ? "DOWN" : "UP");
    send_text(" COUNT=");
    send_uint32(gQueryCount);
    send_text("\r\n");
}

static void handle_byte(uint8_t received)
{
    gLastReceived = received;
    /* 有些终端按 Enter 时会追加 CR/LF；它们不算查询命令。 */
    if (received == '\r' || received == '\n') return;
    if (received == (uint8_t)'?') reply_button_state();
    else send_char((char)received); /* 比如电脑发 A，开发板真正回发 A。 */
}

int main(void)
{
    board_init();
    uart_init();
    gpio_input(S2_PORT, S2_PIN, S2_PINCM, true);

    for (;;) {
        uint8_t received;
        if (uart_get(&received)) handle_byte(received);
    }
}
