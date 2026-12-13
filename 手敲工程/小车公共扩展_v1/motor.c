#include "car.h"

/* STBY is strapped to 3.3 V on this build. PB12 stays disconnected.
 * Select direction only after the PWM compare update crosses a 20 kHz period. */
static const uint32_t in1[] = {MOTOR_LEFT_IN1_PIN, MOTOR_RIGHT_IN1_PIN};
static const uint32_t in2[] = {MOTOR_LEFT_IN2_PIN, MOTOR_RIGHT_IN2_PIN};
static bool driving[2];

void motor_init(void)
{
    gpio_output(MOTOR_PORT,MOTOR_STBY_PIN,MOTOR_STBY_IOMUX,false);
    gpio_output(MOTOR_PORT,in1[0],MOTOR_LEFT_IN1_IOMUX,false);
    gpio_output(MOTOR_PORT,in2[0],MOTOR_LEFT_IN2_IOMUX,false);
    gpio_output(MOTOR_PORT,in1[1],MOTOR_RIGHT_IN1_IOMUX,false);
    gpio_output(MOTOR_PORT,in2[1],MOTOR_RIGHT_IN2_IOMUX,false);
    motor_standby();
}

void motor_standby(void)
{
    gpio_write(MOTOR_PORT,in1[0]|in2[0]|in1[1]|in2[1],false);
    pwm_force_gpio(0,false);
    pwm_force_gpio(1,false);
    driving[0]=driving[1]=false;
}

void motor_set(unsigned wheel,int16_t command)
{
    if(wheel>1)return;
    if(!CAR_HARDWARE_CONFIRMED || command<=0){
        gpio_write(MOTOR_PORT,in1[wheel]|in2[wheel],false);
        pwm_force_gpio(wheel,false);
        driving[wheel]=false;
        return;
    }
    if(command>PWM_LIMIT)command=PWM_LIMIT;
    pwm_write(wheel,(uint16_t)command);
    if(!driving[wheel]){
        delay_us(60);
        int sign=wheel?MOTOR_SIGN_RIGHT:MOTOR_SIGN_LEFT;
        gpio_write(MOTOR_PORT,sign>0?in1[wheel]:in2[wheel],true);
        driving[wheel]=true;
    }
}