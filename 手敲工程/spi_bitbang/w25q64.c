#include "w25q64.h"
#include "soft_spi.h"

bool W25Q64_ReadJedecId(W25Q64_Id *id)
{
    if (id == 0) return false;
    SPI_Begin();
    (void)SPI_TransferByte(0x9FU);
    id->manufacturer = SPI_TransferByte(0xFFU);
    id->memory_type = SPI_TransferByte(0xFFU);
    id->capacity = SPI_TransferByte(0xFFU);
    SPI_End();
    return id->manufacturer != 0x00U && id->manufacturer != 0xFFU;
}
