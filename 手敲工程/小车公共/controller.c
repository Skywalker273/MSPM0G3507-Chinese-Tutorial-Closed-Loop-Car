#include "car.h"
static float clip(float v,float lo,float hi){return v<lo?lo:v>hi?hi:v;}
int16_t pi_update(PIState *s,float target,float measured,bool integral)
{
    if(target<=0){s->integral=0;s->previous=0;return 0;}
    float error=target-measured;
    float proposed=integral?s->integral+KI*CONTROL_PERIOD_S*error:0;
    float raw=KP*error+proposed;
    /* 条件积分抗饱和：已经顶住上限且误差继续要求加速，就不增加积分。 */
    if(!((raw>PWM_LIMIT&&error>0)||(raw<0&&error<0)))s->integral=proposed;
    s->integral=clip(s->integral,0,PWM_LIMIT);
    int16_t output=(int16_t)clip(KP*error+s->integral,0,PWM_LIMIT);
    /* 速度环只驱动车辆向前，禁止低速噪声造成自动反转；实验反转另做。 */
    if(output>s->previous+PWM_SLEW)output=s->previous+PWM_SLEW;
    if(output<s->previous-PWM_SLEW)output=s->previous-PWM_SLEW;
    s->previous=output;return output;
}
