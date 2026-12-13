#include "board.h"
#include "soft_spi.h"

#define CS   BIT(6)
#define MISO BIT(7)
#define MOSI BIT(8)
#define SCLK BIT(9)

void SoftSPI_Init(void)
{
    gpio_output(GPIOB, CS, IOMUX_PINCM23, true);
    gpio_input(GPIOB, MISO, IOMUX_PINCM24, false);
    gpio_output(GPIOB, MOSI, IOMUX_PINCM25, false);
    gpio_output(GPIOB, SCLK, IOMUX_PINCM26, false);
}

void SPI_Begin(void)
{
    gpio_write(GPIOB, SCLK, false);
    gpio_write(GPIOB, CS, false);
    delay_us(2);
}

uint8_t SPI_TransferByte(uint8_t tx)
{
    uint8_t rx = 0;
    for (unsigned bit = 0; bit < 8; bit++) {
        gpio_write(GPIOB, MOSI, (tx & 0x80U) != 0U);
        delay_us(5);
        gpio_write(GPIOB, SCLK, true);
        delay_us(5);
        rx = (uint8_t)((rx << 1) | ((GPIOB->DIN31_0 & MISO) ? 1U : 0U));
        gpio_write(GPIOB, SCLK, false);
        tx <<= 1;
    }
    return rx;
}

void SPI_End(void)
{
    delay_us(2);
    gpio_write(GPIOB, CS, true);
}
