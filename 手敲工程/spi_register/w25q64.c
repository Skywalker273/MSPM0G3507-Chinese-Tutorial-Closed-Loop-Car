#include "w25q64.h"
#include "hard_spi.h"

bool W25Q64_ReadJedecId(W25Q64_Id *id)
{
    uint8_t discard;
    bool ok;
    if (id == 0 || !SPI_Begin()) return false;
    ok = SPI_TransferByte(0x9FU, &discard);
    if (ok) ok = SPI_TransferByte(0xFFU, &id->manufacturer);
    if (ok) ok = SPI_TransferByte(0xFFU, &id->memory_type);
    if (ok) ok = SPI_TransferByte(0xFFU, &id->capacity);
    ok = SPI_End() && ok;
    return ok && id->manufacturer != 0x00U && id->manufacturer != 0xFFU;
}
