/*
 * Copyright (c) 2021, Texas Instruments Incorporated
 * All rights reserved.
 *
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions
 * are met:
 *
 * *  Redistributions of source code must retain the above copyright
 *    notice, this list of conditions and the following disclaimer.
 *
 * *  Redistributions in binary form must reproduce the above copyright
 *    notice, this list of conditions and the following disclaimer in the
 *    documentation and/or other materials provided with the distribution.
 *
 * *  Neither the name of Texas Instruments Incorporated nor the names of
 *    its contributors may be used to endorse or promote products derived
 *    from this software without specific prior written permission.
 *
 * THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
 * AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO,
 * THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR
 * PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR
 * CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL,
 * EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO,
 * PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS;
 * OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY,
 * WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR
 * OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE,
 * EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 */

#include "ti_msp_dl_config.h"

/* QEI 的 PHA/PHB 由 SysConfig 固定命名，分别接 PA29/PA30。 */
/* 板载红灯 LED_RED 在 SysConfig 中命名，生成宏直接使用。PA0 低电平亮。 */

int main(void)
{
    SYSCFG_DL_init();

    /* 手敲提示：开启CPU侧中断；外设IMASK和清pending是不同步骤。 */
    NVIC_EnableIRQ(QEI_0_INST_INT_IRQN);

    /* 手敲提示：配置完成后才启动计数。断点暂停行为需独立核对。 */
    DL_TimerG_startCounter(QEI_0_INST);

    while (1) {
        /* 手敲提示：等待中断；低功耗模式与时钟是否关闭由SYSCTL策略决定。 */
        __WFI();
    }
}

void QEI_0_INST_IRQHandler(void)
{
    switch (DL_TimerG_getPendingInterrupt(QEI_0_INST)) {
        case DL_TIMER_IIDX_DIR_CHANGE:
            if (DL_TimerG_getQEIDirection(QEI_0_INST) == DL_TIMER_QEI_DIR_DOWN)
                /* 手敲提示：输出锁存写低；LED是否亮取决于板上极性。 */
                DL_GPIO_clearPins(GPIO_LEDS_PORT, GPIO_LEDS_LED_RED_PIN);
            else
                /* 手敲提示：输出锁存写高；PA0/PA1开漏脚只释放，必须有上拉。 */
                DL_GPIO_setPins(GPIO_LEDS_PORT, GPIO_LEDS_LED_RED_PIN);
        default:
            break;
    }
}
