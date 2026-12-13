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

static bool send_address(uint32_t address)
{
    uint8_t ignored;
    return SPI_TransferByte((uint8_t)(address >> 16), &ignored) &&
           SPI_TransferByte((uint8_t)(address >> 8), &ignored) &&
           SPI_TransferByte((uint8_t)address, &ignored);
}

static bool write_enable(void)
{
    uint8_t ignored;
    if (!SPI_Begin()) return false;
    bool ok = SPI_TransferByte(0x06U, &ignored);
    ok = SPI_End() && ok;
    if (!ok || !SPI_Begin()) return false;
    uint8_t status = 0;
    ok = SPI_TransferByte(0x05U, &ignored) &&
         SPI_TransferByte(0xFFU, &status);
    ok = SPI_End() && ok;
    return ok && (status & 0x02U) != 0U;
}

/* WIP=1 表示芯片还在处理，必须等待后续写/读状态。 */
static bool wait_ready(void)
{
    for (uint32_t attempt = 0; attempt < 100000UL; attempt++) {
        uint8_t ignored, status;
        if (!SPI_Begin()) return false;
        bool ok = SPI_TransferByte(0x05U, &ignored) &&
                  SPI_TransferByte(0xFFU, &status);
        ok = SPI_End() && ok;
        if (!ok) return false;
        if ((status & 1U) == 0U) return true;
    }
    return false;
}

bool W25Q64_Read(uint32_t address, uint8_t *data, uint16_t length)
{
    uint8_t ignored;
    if (data == 0 || length == 0 || address >= 0x800000UL || length > 0x800000UL - address) return false;
    if (!wait_ready() || !SPI_Begin()) return false;
    bool ok = SPI_TransferByte(0x03U, &ignored) && send_address(address);
    for (uint16_t i = 0; ok && i < length; i++) {
        ok = SPI_TransferByte(0xFFU, &data[i]);
    }
    ok = SPI_End() && ok;
    return ok;
}

bool W25Q64_EraseSector(uint32_t address)
{
    uint8_t ignored;
    if ((address & 0xFFFUL) != 0UL || address >= 0x800000UL) return false;
    if (!wait_ready() || !write_enable() || !SPI_Begin()) return false;
    bool ok = SPI_TransferByte(0x20U, &ignored) && send_address(address);
    ok = SPI_End() && ok;
    return ok && wait_ready();
}

bool W25Q64_PageProgram(uint32_t address, const uint8_t *data, uint16_t length)
{
    uint8_t ignored;
    if (data == 0 || length == 0 || length > 256U ||
        (address & 0xFFUL) + length > 256UL || address >= 0x800000UL || length > 0x800000UL - address) return false;
    if (!wait_ready() || !write_enable() || !SPI_Begin()) return false;
    bool ok = SPI_TransferByte(0x02U, &ignored) && send_address(address);
    for (uint16_t i = 0; ok && i < length; i++) {
        ok = SPI_TransferByte(data[i], &ignored);
    }
    ok = SPI_End() && ok;
    return ok && wait_ready();
}
