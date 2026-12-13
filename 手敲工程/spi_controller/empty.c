/*
 * Copyright (c) 2020, Texas Instruments Incorporated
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
#include "board.h"
#include "hard_spi.h"
#include "w25q64.h"

/* 先只读，确认是 8 MiB 芯片且目标扇区没有要保留的数据，再手动改为 1。 */
#define ENABLE_FLASH_WRITE_DEMO 0
#define TEST_SECTOR_ADDRESS 0x007FF000UL /* 8 MiB 器件的最后一个 4 KiB 扇区。 */

volatile W25Q64_Id gJedecId;
volatile uint8_t gBefore[4], gAfter[4];
volatile uint8_t gFlashStep; /* 1=ID好,2=原内容已读,3=擦除好,4=写入好,5=校验好,0xE*=失败 */

int main(void)
{
    const uint8_t sample[4] = {0x53U, 0x50U, 0x49U, 0x21U}; /* "SPI!" */
    W25Q64_Id id;
    uint8_t before[4], after[4];
    board_init();
    HardSPI_Init();
    uart_init();

    if (!W25Q64_ReadJedecId(&id) || id.manufacturer != 0xEFU || id.capacity != 0x17U) {
        gFlashStep = 0xE1U;
        uart_text("STOP: expected Winbond 64 Mbit JEDEC ID; check the actual module\r\n");
        for (;;) { delay_ms(1000); }
    }
    gJedecId = id;
    gFlashStep = 1U;
    if (!W25Q64_Read(TEST_SECTOR_ADDRESS, before, sizeof before)) {
        gFlashStep = 0xE2U;
        uart_text("STOP: test sector read failed\r\n");
        for (;;) { delay_ms(1000); }
    }
    for (unsigned i = 0; i < 4; i++) gBefore[i] = before[i];
    gFlashStep = 2U;
    uart_text("Read test sector first. Enable erase only after checking its contents.\r\n");

#if ENABLE_FLASH_WRITE_DEMO
    if (!W25Q64_EraseSector(TEST_SECTOR_ADDRESS)) {
        gFlashStep = 0xE3U;
        uart_text("STOP: sector erase failed or timed out\r\n");
        for (;;) { delay_ms(1000); }
    }
    gFlashStep = 3U;
    if (!W25Q64_PageProgram(TEST_SECTOR_ADDRESS, sample, sizeof sample)) {
        gFlashStep = 0xE4U;
        uart_text("STOP: page program failed or timed out\r\n");
        for (;;) { delay_ms(1000); }
    }
    gFlashStep = 4U;
#else
    (void)sample;
#endif
    if (!W25Q64_Read(TEST_SECTOR_ADDRESS, after, sizeof after)) {
        gFlashStep = 0xE5U;
        uart_text("STOP: readback failed\r\n");
        for (;;) { delay_ms(1000); }
    }
    for (unsigned i = 0; i < 4; i++) gAfter[i] = after[i];
#if ENABLE_FLASH_WRITE_DEMO
    for (unsigned i = 0; i < 4; i++) {
        if (after[i] != sample[i]) {
            gFlashStep = 0xE6U;
            uart_text("STOP: readback mismatch\r\n");
            for (;;) { delay_ms(1000); }
        }
    }
    gFlashStep = 5U;
    uart_text("Flash write/readback passed; power-cycle and inspect gAfter again.\r\n");
#else
    uart_text("Read-only stage passed; see gBefore/gAfter in CCS.\r\n");
#endif
    for (;;) { delay_ms(1000); }
}
