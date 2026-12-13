#ifndef LEARN_SOFT_SPI_H
#define LEARN_SOFT_SPI_H
#include <stdint.h>
void SoftSPI_Init(void);
void SPI_Begin(void);
uint8_t SPI_TransferByte(uint8_t tx);
void SPI_End(void);
#endif
