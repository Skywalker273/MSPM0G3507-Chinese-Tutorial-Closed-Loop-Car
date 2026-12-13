#include "board.h"
#include "soft_spi.h"
#include "w25q64.h"

/* 调试器观察 gJedecId；同时通过板载 XDS110 串口输出。 */
volatile W25Q64_Id gJedecId;

int main(void)
{
    board_init();
    uart_init();
    SoftSPI_Init();
    for (;;) {
        W25Q64_Id id;
        if (W25Q64_ReadJedecId(&id)) {
            gJedecId = id;
            uart_text("SPI software JEDEC (decimal): ");
            uart_int(id.manufacturer);
            uart_text(" ");
            uart_int(id.memory_type);
            uart_text(" ");
            uart_int(id.capacity);
            uart_text("\r\n");
        } else {
            uart_text("SPI read failed: check CS/SCLK/MOSI/MISO, 3.3V, GND\r\n");
        }
        delay_ms(1000);
    }
}
