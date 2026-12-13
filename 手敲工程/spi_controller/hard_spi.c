#include "ti_msp_dl_config.h"
#include "hard_spi.h"

/* 有界轮询：传感器没接好时程序也应返回错误，不能无限等待。 */
#define SPI_WAIT_LIMIT 1000000UL

void HardSPI_Init(void)
{
    SYSCFG_DL_init();
    /* 一次 Flash 命令通常含多个字节。GPIO 手动保持 CS，不让硬件逐字节释放。 */
    DL_GPIO_initDigitalOutput(GPIO_SPI_0_IOMUX_CS0);
    DL_GPIO_setPins(GPIO_SPI_0_CS0_PORT, GPIO_SPI_0_CS0_PIN);
    DL_GPIO_enableOutput(GPIO_SPI_0_CS0_PORT, GPIO_SPI_0_CS0_PIN);
}

bool SPI_Begin(void)
{
    uint32_t limit = SPI_WAIT_LIMIT;
    while (DL_SPI_isBusy(SPI_0_INST) && --limit) { }
    if (limit == 0) return false;
    while (!DL_SPI_isRXFIFOEmpty(SPI_0_INST)) {
        (void)DL_SPI_receiveData8(SPI_0_INST);
    }
    DL_GPIO_clearPins(GPIO_SPI_0_CS0_PORT, GPIO_SPI_0_CS0_PIN);
    return true;
}

bool SPI_TransferByte(uint8_t tx, uint8_t *rx)
{
    uint32_t limit = SPI_WAIT_LIMIT;
    if (rx == 0) return false;
    while (DL_SPI_isTXFIFOFull(SPI_0_INST) && --limit) { }
    if (limit == 0) return false;
    DL_SPI_transmitData8(SPI_0_INST, tx);
    limit = SPI_WAIT_LIMIT;
    while (DL_SPI_isRXFIFOEmpty(SPI_0_INST) && --limit) { }
    if (limit == 0) return false;
    *rx = DL_SPI_receiveData8(SPI_0_INST);
    return true;
}

bool SPI_End(void)
{
    uint32_t limit = SPI_WAIT_LIMIT;
    while (DL_SPI_isBusy(SPI_0_INST) && --limit) { }
    DL_GPIO_setPins(GPIO_SPI_0_CS0_PORT, GPIO_SPI_0_CS0_PIN);
    return limit != 0;
}
