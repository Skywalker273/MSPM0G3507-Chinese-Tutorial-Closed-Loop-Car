#ifndef LEARN_HARD_SPI_H
#define LEARN_HARD_SPI_H
#include <stdbool.h>
#include <stdint.h>
void HardSPI_Init(void);
bool SPI_Begin(void);
bool SPI_TransferByte(uint8_t tx, uint8_t *rx);
bool SPI_End(void);
#endif
