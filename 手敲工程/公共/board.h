/* 本教程编写的教学代码；寄存器定义来自 TI MSPM0 SDK 固定快照。
 * 适用：MSPM0G3507 / LP-MSPM0G3507；复位后的 SYSOSC=32MHz。
 * 本文件不改 NONMAIN，不重配 SWD，不把所有“未使用”引脚设为输出。
 */
#ifndef LEARN_BOARD_H
#define LEARN_BOARD_H
#include <ti/devices/msp/msp.h>
#include <ti/driverlib/driverlib.h>
#include <stdint.h>
#include <stdbool.h>
#define BIT(n) (UINT32_C(1) << (n))
#define CPU_HZ UINT32_C(32000000)
/* 本板串口桥接和双路 PWM 的物理映射；PINCM 不是 PA/PB 脚号。 */
#define BOARD_UART_TX_PORT GPIOA
#define BOARD_UART_TX_PIN BIT(10)
#define BOARD_UART_TX_IOMUX IOMUX_PINCM21
#define BOARD_UART_RX_PORT GPIOA
#define BOARD_UART_RX_PIN BIT(11)
#define BOARD_UART_RX_IOMUX IOMUX_PINCM22
#define BOARD_PWMA_PORT GPIOA
#define BOARD_PWMA_PIN BIT(12)
#define BOARD_PWMA_IOMUX IOMUX_PINCM34
#define BOARD_PWMB_PORT GPIOA
#define BOARD_PWMB_PIN BIT(13)
#define BOARD_PWMB_IOMUX IOMUX_PINCM35
void board_init(void);
void delay_us(uint32_t us);
void delay_ms(uint32_t ms);
void gpio_output(GPIO_Regs *port,uint32_t pin,uint32_t pincm,bool high);
void gpio_input(GPIO_Regs *port,uint32_t pin,uint32_t pincm,bool pullup);
void gpio_write(GPIO_Regs *port,uint32_t pin,bool high);
void gpio_release(GPIO_Regs *port,uint32_t pin);
void gpio_pull_low(GPIO_Regs *port,uint32_t pin);
void uart_init(void);
bool uart_get(uint8_t *value);
bool uart_try_put(uint8_t value);
bool uart_put(uint8_t value);
void uart_text(const char *text);
void uart_int(int32_t value);
void pwm_init(void);
void pwm_write(unsigned channel,uint16_t permille);
void pwm_force_gpio(unsigned channel,bool high);
void pwm_resume(unsigned channel);
void tick_10ms_init(void);
#endif
