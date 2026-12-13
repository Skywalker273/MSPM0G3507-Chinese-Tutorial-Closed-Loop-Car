#include "car.h"
static const uint32_t in1[2]={MOTOR_LEFT_IN1_PIN,MOTOR_RIGHT_IN1_PIN};
static const uint32_t in2[2]={MOTOR_LEFT_IN2_PIN,MOTOR_RIGHT_IN2_PIN};
static int previous_sign[2]={0,0};
void motor_init(void)
{
    /* 最先把STBY拉低。PB12=PINCM29；不能让驱动在配置方向/PWM时开启。 */
    gpio_output(MOTOR_PORT,MOTOR_STBY_PIN,MOTOR_STBY_IOMUX,false);
    gpio_output(MOTOR_PORT,MOTOR_LEFT_IN1_PIN,MOTOR_LEFT_IN1_IOMUX,false);
    gpio_output(MOTOR_PORT,MOTOR_LEFT_IN2_PIN,MOTOR_LEFT_IN2_IOMUX,false);
    gpio_output(MOTOR_PORT,MOTOR_RIGHT_IN1_PIN,MOTOR_RIGHT_IN1_IOMUX,false);
    gpio_output(MOTOR_PORT,MOTOR_RIGHT_IN2_PIN,MOTOR_RIGHT_IN2_IOMUX,false);
    gpio_output(BOARD_PWMA_PORT,BOARD_PWMA_PIN,BOARD_PWMA_IOMUX,false);
    gpio_output(BOARD_PWMB_PORT,BOARD_PWMB_PIN,BOARD_PWMB_IOMUX,false);
}
void motor_standby(void)
{
    gpio_write(MOTOR_PORT,MOTOR_STBY_PIN,false); /* Toshiba真值表：两路输出高阻。 */
    pwm_force_gpio(0,false);pwm_force_gpio(1,false);
    gpio_write(MOTOR_PORT,MOTOR_LEFT_IN1_PIN|MOTOR_LEFT_IN2_PIN|MOTOR_RIGHT_IN1_PIN|MOTOR_RIGHT_IN2_PIN,false);
    previous_sign[0]=previous_sign[1]=0;
}
void motor_enable(void)
{
    if(CAR_HARDWARE_CONFIRMED){
        if(!(MOTOR_PORT->DOUT31_0&MOTOR_STBY_PIN))delay_us(60); /* 等待超过一个20kHz周期，跨过复用切换过渡。 */
        gpio_write(MOTOR_PORT,MOTOR_STBY_PIN,true);
    }
}
void motor_brake(unsigned wheel)
{
    if(wheel>1)return;
    gpio_write(MOTOR_PORT,in1[wheel]|in2[wheel],true);
    pwm_force_gpio(wheel,false); /* IN1=IN2=H，PWM任意→短刹车。 */
    previous_sign[wheel]=0;
}
void motor_coast(unsigned wheel)
{
    if(wheel>1)return;
    gpio_write(MOTOR_PORT,in1[wheel]|in2[wheel],false);
    pwm_force_gpio(wheel,true); /* IN1=IN2=L且PWM=H→Stop高阻，PWM=L不是本条Stop。 */
    previous_sign[wheel]=0;
}
void motor_set(unsigned wheel,int16_t command)
{
    if(wheel>1)return;
    if(!CAR_HARDWARE_CONFIRMED){motor_standby();return;}
    if(command>PWM_LIMIT)command=PWM_LIMIT;
    if(command< -PWM_LIMIT)command= -PWM_LIMIT;
    if(command==0){motor_coast(wheel);return;}
    int sign=command>0?1:-1;
    if(previous_sign[wheel]==0)gpio_write(MOTOR_PORT,MOTOR_STBY_PIN,false);
    if(previous_sign[wheel]!=0&&previous_sign[wheel]!=sign){
        /* 先关闭整片驱动再换向。1ms是教学保护间隔，不等于电机已经停转。
         * 正常闭环不请求反转；反转台架实验须先目视停稳再发新命令。 */
        motor_standby();delay_ms(1);
    }
    int physical=sign*(wheel?MOTOR_SIGN_RIGHT:MOTOR_SIGN_LEFT);
    gpio_write(MOTOR_PORT,in1[wheel],physical>0);
    gpio_write(MOTOR_PORT,in2[wheel],physical<0);
    pwm_write(wheel,(uint16_t)(command>0?command:-command));
    previous_sign[wheel]=sign;
}
