/* 每个car01..car16/empty.c定义CAR_STAGE，逐关复用这一份可读完整程序。
 * stage1..3只检查UART；stage4 GPIO；stage5无VM验PWM；stage6..7开环；
 * stage8..11手转编码器；stage12固定周期日志；stage13 P；14 PI；15/16距离校正。
 */
#include "car.h"
#ifndef CAR_STAGE
#define CAR_STAGE 1
#endif
volatile uint32_t control_ticks=0;
void TIMG6_IRQHandler(void)
{
    if(DL_TimerG_getPendingInterrupt(TIMG6)==DL_TIMER_IIDX_ZERO)control_ticks++;
}
static bool calibration_ready(void)
{
    return CAR_HARDWARE_CONFIRMED&&ENCODER_DIRECTION_CONFIRMED&&
        COUNTS_PER_WHEEL_REV_LEFT>0&&COUNTS_PER_WHEEL_REV_RIGHT>0&&
        WHEEL_DIAMETER_MM_LEFT>0&&WHEEL_DIAMETER_MM_RIGHT>0;
}
int main(void)
{
    board_init();
    if(CAR_STAGE>=4)motor_init(); /* STBY在串口打印之前已拉低。 */
    uart_init();uart_text("MG310 LAB stage=");uart_int(CAR_STAGE);uart_text(" 9600 8N1\r\n");
    if(CAR_STAGE<4){while(1){uint8_t b;if(uart_get(&b))uart_put(b);}}
    gpio_input(BUTTON_S2_PORT,BUTTON_S2_PIN,BUTTON_S2_IOMUX,true); /* S2按下为低，释放为高。 */
    if(CAR_STAGE>=5)pwm_init();
    if(CAR_STAGE==5){pwm_write(0,250);pwm_write(1,500);} /* STBY一直低，只测20kHz。 */
    if(CAR_STAGE>=8)encoder_init(CAR_STAGE>=10);
    tick_10ms_init();
    EncoderSnapshot last=encoder_snapshot();PIState pi[2]={{0,0},{0,0}};
    uint32_t handled=control_ticks,start=0,last_command=0,invalid_baseline=0;bool running=false,fault=false,button_released=false;
    int16_t openloop=150;unsigned wheel_mask=CAR_STAGE==6?1U:3U;
    float distance[2]={0,0};int32_t delta[2]={0,0};
    int16_t output[2]={0,0};
    uint32_t no_edge_ticks[2]={0,0};
    while(1){
        log_pump(); /* 一次最多向FIFO放一个字节，立即返回。 */
        uint8_t command;
        if(uart_get(&command)){
            if(command=='s'){motor_standby();running=false;}
            if(command=='c'&&!running){fault=false;pi[0]=(PIState){0,0};pi[1]=(PIState){0,0};EncoderSnapshot s=encoder_snapshot();invalid_baseline=s.invalid[0]+s.invalid[1];}
            if(command=='g')last_command=control_ticks;
            if(!running&&CAR_STAGE<=7){
                if(command=='l')wheel_mask=1U;
                if(command=='r')wheel_mask=2U;
                if(command=='v')openloop=(int16_t)-openloop; /* 先s停机且目视停稳，再v选择下次反向。 */
                if(command=='b'){motor_brake(0);motor_brake(1);motor_enable();}
                if(command=='o'){motor_coast(0);motor_coast(1);motor_enable();}
            }
        }
        uint32_t now=control_ticks;
        if(now==handled)continue;
        if(now-handled>1U&&running){fault=true;running=false;motor_standby();} /* 控制主循环失约。 */
        handled=now;
        EncoderSnapshot sample=encoder_snapshot();
        for(unsigned i=0;i<2;i++){delta[i]=(int32_t)(sample.raw[i]-last.raw[i]);last.raw[i]=sample.raw[i];}
        bool pressed=(BUTTON_S2_PORT->DIN31_0&BUTTON_S2_PIN)==0;
        if(!pressed)button_released=true;
        if(pressed&&button_released&&!running&&!fault){
            button_released=false;
            bool needs_closed_loop=CAR_STAGE>=13;
            if(CAR_HARDWARE_CONFIRMED&&(!needs_closed_loop||calibration_ready())&&
                ((CAR_STAGE>=6&&CAR_STAGE<=7)||CAR_STAGE>=12)){
                running=true;start=now;last_command=now;distance[0]=distance[1]=0;
                pi[0]=(PIState){0,0};pi[1]=(PIState){0,0}; /* 先设置两路PWM，再由下面的分支打开STBY。 */
            }
        }
        uint64_t edges=(uint64_t)(delta[0]<0?-(int64_t)delta[0]:delta[0])+
                       (uint64_t)(delta[1]<0?-(int64_t)delta[1]:delta[1]);
        if(running&&(now-start>=RUN_LIMIT_TICKS||now-last_command>=COMMAND_TIMEOUT_TICKS||
           sample.invalid[0]+sample.invalid[1]-invalid_baseline>10U||edges>MAX_TOTAL_EDGE_RATE/100U)){
            running=false;fault=true;motor_standby();
        }
        if(running&&CAR_STAGE>=13){
            float cpr[2]={COUNTS_PER_WHEEL_REV_LEFT,COUNTS_PER_WHEEL_REV_RIGHT};
            float diameter[2]={WHEEL_DIAMETER_MM_LEFT,WHEEL_DIAMETER_MM_RIGHT};
            float circumference[2]={3.14159265f*diameter[0],3.14159265f*diameter[1]};
            float step_mm=TARGET_SPEED_MM_S*CONTROL_PERIOD_S;
            float target[2]={step_mm*cpr[0]/circumference[0],step_mm*cpr[1]/circumference[1]};
            for(unsigned i=0;i<2;i++)distance[i]+=(float)delta[i]*3.14159265f*diameter[i]/cpr[i];
            if(CAR_STAGE>=15){
                float correction=(distance[0]-distance[1])*STRAIGHT_GAIN;
                /* 先换算到毫米再比较，左右CPR/轮径不同时不能直接相减raw计数。 */
                float max_correction=step_mm*0.2f;
                if(correction>max_correction)correction=max_correction;
                if(correction< -max_correction)correction= -max_correction;
                target[0]-=correction*cpr[0]/circumference[0];target[1]+=correction*cpr[1]/circumference[1];
            }
            for(unsigned i=0;i<(CAR_STAGE==13?1U:2U);i++){
                output[i]=pi_update(&pi[i],target[i],(float)delta[i],CAR_STAGE>=14);
                motor_set(i,output[i]);
            }
            if(CAR_STAGE==13){motor_coast(1);output[1]=0;}
            motor_enable();
        }else if(running){
            output[0]=(wheel_mask&1U)?openloop:0;output[1]=(CAR_STAGE>=7&&(wheel_mask&2U))?openloop:0;
            motor_set(0,output[0]);
            if(CAR_STAGE>=7)motor_set(1,output[1]);
            motor_enable();
        }
        if(!running){output[0]=output[1]=0;no_edge_ticks[0]=no_edge_ticks[1]=0;}
        if(CAR_STAGE>=16&&running){
            for(unsigned i=0;i<2;i++){
                if(output[i]>=100&&delta[i]==0)no_edge_ticks[i]++;else no_edge_ticks[i]=0;
                /* “有输出而无反馈”只是一种异常征兆，不诊断具体是断线还是堵转。
                 * 本阈值必须与最低速度/CPR核对；不替代电流、温度或电压保护。 */
                if(no_edge_ticks[i]>=50U){running=false;fault=true;motor_standby();output[0]=output[1]=0;}
            }
        }
        if(now%10U==0){ /* 每100ms一帧，9600bps下控制带宽有余量。 */
            int32_t l=CAR_STAGE>=12?delta[0]:(int32_t)sample.raw[0];
            int32_t r=CAR_STAGE>=12?delta[1]:(int32_t)sample.raw[1];
            log_frame(l,r,(int32_t)(sample.invalid[0]+sample.invalid[1]),fault?-1:running?1:0,output[0],output[1]);
        }
    }
}
