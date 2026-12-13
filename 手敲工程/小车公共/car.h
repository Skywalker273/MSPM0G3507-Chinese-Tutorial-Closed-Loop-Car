#ifndef LEARN_CAR_H
#define LEARN_CAR_H
#include "board.h"
#include "car_config.h"
/* 一眼看懂信号名，再从这里追到真实端口、位和 PINCM。 */
#define MOTOR_PORT GPIOB
#define MOTOR_STBY_PIN BIT(12)
#define MOTOR_STBY_IOMUX IOMUX_PINCM29
#define MOTOR_LEFT_IN1_PIN BIT(6)
#define MOTOR_LEFT_IN1_IOMUX IOMUX_PINCM23
#define MOTOR_LEFT_IN2_PIN BIT(7)
#define MOTOR_LEFT_IN2_IOMUX IOMUX_PINCM24
#define MOTOR_RIGHT_IN1_PIN BIT(8)
#define MOTOR_RIGHT_IN1_IOMUX IOMUX_PINCM25
#define MOTOR_RIGHT_IN2_PIN BIT(9)
#define MOTOR_RIGHT_IN2_IOMUX IOMUX_PINCM26
/* PA12/PWMA 与 PA13/PWMB 的物理映射统一放在公共/board.h 的 BOARD_PWMA/PWMB 中。 */
#define ENC_PORT GPIOB
#define ENC_LEFT_A_BIT 14U
#define ENC_LEFT_B_BIT 15U
#define ENC_RIGHT_A_BIT 16U
#define ENC_RIGHT_B_BIT 17U
#define ENC_LEFT_A_PIN BIT(ENC_LEFT_A_BIT)
#define ENC_LEFT_B_PIN BIT(ENC_LEFT_B_BIT)
#define ENC_RIGHT_A_PIN BIT(ENC_RIGHT_A_BIT)
#define ENC_RIGHT_B_PIN BIT(ENC_RIGHT_B_BIT)
#define ENC_LEFT_A_IOMUX IOMUX_PINCM31
#define ENC_LEFT_B_IOMUX IOMUX_PINCM32
#define ENC_RIGHT_A_IOMUX IOMUX_PINCM33
#define ENC_RIGHT_B_IOMUX IOMUX_PINCM43
#define BUTTON_S2_PORT GPIOB
#define BUTTON_S2_PIN BIT(21)
#define BUTTON_S2_IOMUX IOMUX_PINCM49
typedef struct {uint32_t raw[2],invalid[2];} EncoderSnapshot;
typedef struct {float integral;int16_t previous;} PIState;
void motor_init(void);
void motor_standby(void);
void motor_brake(unsigned wheel);
void motor_coast(unsigned wheel);
void motor_set(unsigned wheel,int16_t command);
void motor_enable(void);
void encoder_init(bool both);
EncoderSnapshot encoder_snapshot(void);
int16_t pi_update(PIState *state,float target,float measured,bool integral);
void log_frame(int32_t left,int32_t right,int32_t invalid,int32_t status,int32_t output_left,int32_t output_right);
void log_pump(void);
extern volatile uint32_t control_ticks;
#endif
