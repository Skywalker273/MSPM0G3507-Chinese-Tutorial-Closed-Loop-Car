/*
 * Copyright (c) 2023, Texas Instruments Incorporated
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

#define DMA_TRANSFER_SIZE_WORDS (16)

const uint32_t gSrcData[DMA_TRANSFER_SIZE_WORDS] = {0x00000000, 0x10101010,
    0x20202020, 0x30303030, 0x40404040, 0x50505050, 0x60606060, 0x70707070,
    0x80808080, 0x90909090, 0xA0A0A0A0, 0xB0B0B0B0, 0xC0C0C0C0, 0xD0D0D0D0,
    0xE0E0E0E0, 0xF0F0F0F0};
uint32_t gDstData[DMA_TRANSFER_SIZE_WORDS];

volatile bool gChannel0InterruptTaken = false;
volatile bool gVerifyResult           = false;


int main(void)
{
    /*
     * Initialize the DMA peripheral and set up a transaction according to
     * the parameters defined in ti_msp_dl_config.h. The LED (USER_LED_1)
     * should be off.
     */
    SYSCFG_DL_init();

    /* Setup interrupts on device */
    /* 手敲提示：中断返回后继续主循环，给主循环处理结果的机会。 */
    DL_SYSCTL_disableSleepOnExit();
    /* 手敲提示：开启CPU侧中断；外设IMASK和清pending是不同步骤。 */
    NVIC_EnableIRQ(DMA_INT_IRQn);

    /* Configure DMA source, destination and size */
    /* 手敲提示：装入DMA源起始地址；是否递增由通道配置决定。 */
    DL_DMA_setSrcAddr(DMA, DMA_CH0_CHAN_ID, (uint32_t) &gSrcData[0]);
    /* 手敲提示：装入目标起始地址；核对数组空间、对齐和缓冲区所有权。 */
    DL_DMA_setDestAddr(DMA, DMA_CH0_CHAN_ID, (uint32_t) &gDstData[0]);
    /* 手敲提示：传输数量按数据项计数，不能未经换算就当字节数。 */
    DL_DMA_setTransferSize(
        DMA, DMA_CH0_CHAN_ID, sizeof(gSrcData) / sizeof(uint32_t));
    /* 手敲提示：地址、数量、宽度和触发源就绪后，才允许通道工作。 */
    DL_DMA_enableChannel(DMA, DMA_CH0_CHAN_ID);

    /* Start block transfer */
    gChannel0InterruptTaken = false;
    /* 手敲提示：软件触发搬运；外设触发工程则由相应外设事件启动。 */
    DL_DMA_startTransfer(DMA, DMA_CH0_CHAN_ID);

    /* Wait for transfer */
    while (gChannel0InterruptTaken == false) {
        /* 手敲提示：等待事件；醒来后仍要检查共享标志，不把唤醒当完成证明。 */
        __WFE();
    }

    gVerifyResult = true;
    for (int i = 0; i < DMA_TRANSFER_SIZE_WORDS; i++) {
        gVerifyResult &= gSrcData[i] == gDstData[i];
    }


    /* Program completed. The LED should turn on */
    /* 手敲提示：输出锁存写低；LED是否亮取决于板上极性。 */
    DL_GPIO_clearPins(
        GPIO_LEDS_PORT, GPIO_LEDS_USER_LED_1_PIN | GPIO_LEDS_USER_TEST_PIN);

    /* Breakpoint to inspect verification result */
    /* 手敲提示：这里是有意的调试断点，通常用于观察验收结果，不是程序死循环。 */
    __BKPT(0);

    while (1) {
        /* 手敲提示：等待中断；低功耗模式与时钟是否关闭由SYSCTL策略决定。 */
        __WFI();
    }
}

void DMA_IRQHandler(void)
{
    /* Example interrupt code -- just used to break the WFI in this example */
    switch (DL_DMA_getPendingInterrupt(DMA)) {
        case DL_DMA_EVENT_IIDX_DMACH0:
            gChannel0InterruptTaken = true;
            break;
        default:
            break;
    }
}
