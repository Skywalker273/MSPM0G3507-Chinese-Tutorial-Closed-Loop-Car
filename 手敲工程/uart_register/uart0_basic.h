/* 第一节 UART 底层：对外只给 empty.c 一个初始化和一个发送入口。 */
#ifndef LEARN_UART0_BASIC_H
#define LEARN_UART0_BASIC_H

#include <stdint.h>
#include <stdbool.h>

void UART0_BasicInit(void);
bool UART0_BasicSend(uint8_t value);

#endif
