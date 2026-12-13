#ifndef LEARN_W25Q64_H
#define LEARN_W25Q64_H
#include <stdbool.h>
#include <stdint.h>
typedef struct {
    uint8_t manufacturer;
    uint8_t memory_type;
    uint8_t capacity;
} W25Q64_Id;
bool W25Q64_ReadJedecId(W25Q64_Id *id);
bool W25Q64_Read(uint32_t address, uint8_t *data, uint16_t length);
bool W25Q64_EraseSector(uint32_t address);
bool W25Q64_PageProgram(uint32_t address, const uint8_t *data, uint16_t length);
#endif
