#include "car.h"

typedef enum { IDLE, RUN, DECEL, DONE, LOCKED } State;
enum { S2_STOP=1, SERIAL_STOP, DEADLINE, HEARTBEAT, TIME_LIMIT, STALL, ENCODER, CONFIG };
static State state;
static unsigned reason, quiet, held, debounce, no_progress[2];
static bool pressed, released, reset_armed, gesture;
static uint32_t started, heartbeat;
static float goal=100, distance[2], per_mm[2];
static float expected_without_edge[2];
static PIState pi[2];
volatile uint32_t control_ticks;
void TIMG6_IRQHandler(void)
{
    if(DL_TimerG_getPendingInterrupt(TIMG6)==DL_TIMER_IIDX_ZERO)control_ticks++;
}

static bool moving(void){return state==RUN || state==DECEL;}

static void stop(State next,unsigned why)
{
    motor_standby();
    state=next;
    reason=why;
    gesture=false;
    reset_armed=false;
    quiet=0;
}

static void start(uint32_t now)
{
    if(!CAR_HARDWARE_CONFIRMED || !ENCODER_DIRECTION_CONFIRMED ||
       !(per_mm[0]>0 && per_mm[1]>0 && goal>=100 && goal<=500 &&
         TARGET_SPEED_MM_S>=5 && TARGET_SPEED_MM_S<=100 &&
         (per_mm[0]+per_mm[1])*TARGET_SPEED_MM_S < MAX_TOTAL_EDGE_RATE)){
        stop(LOCKED,CONFIG);
        return;
    }
    for(unsigned i=0;i<2;i++){
        distance[i]=0;
        no_progress[i]=0;
        expected_without_edge[i]=0;
        pi[i]=(PIState){0};
    }
    started=heartbeat=now;
    reason=0;
    state=RUN;
}

/* Three identical samples debounce an edge. Release after a long gesture
 * cannot start a second gesture. Reset requires a fresh press after release. */
static void button(bool low,uint32_t now)
{
    if(low==pressed)debounce=0;
    else if(++debounce==3){
        debounce=0;
        pressed=low;
        if(pressed){
            held=0;
            gesture=released;
            released=false;
        }else{
            released=true;
            if(state==LOCKED)reset_armed=true;
            if(gesture && held<100 && quiet>=50 && (state==IDLE || state==DONE))start(now);
            gesture=false;
        }
    }
    if(!low && !pressed && !debounce){
        released=true;
        if(state==LOCKED)reset_armed=true;
    }
    if(!pressed || !gesture)return;
    if(held<200)held++;
    if(moving() && held>=100)stop(LOCKED,S2_STOP);
    else if(state==LOCKED && reset_armed && held>=200 && quiet>=200)stop(IDLE,0);
}

static void control(uint32_t now,const int32_t delta[2],bool invalid)
{
    if(invalid){stop(LOCKED,ENCODER);return;}
    if(now-heartbeat>=COMMAND_TIMEOUT_TICKS){stop(LOCKED,HEARTBEAT);return;}
    if(now-started>=RUN_LIMIT_TICKS){stop(LOCKED,TIME_LIMIT);return;}
    for(unsigned i=0;i<2;i++){
        if(delta[i]<0 || (uint32_t)delta[i]>MAX_TOTAL_EDGE_RATE/100){
            stop(LOCKED,ENCODER);return;
        }
        distance[i]+=delta[i]/per_mm[i];
    }
    if((uint32_t)delta[0]+(uint32_t)delta[1]>MAX_TOTAL_EDGE_RATE/100){stop(LOCKED,ENCODER);return;}
    float remaining=goal-(distance[0]+distance[1])*0.5f;
    if(remaining<=0){stop(DONE,0);return;}
    float speed=TARGET_SPEED_MM_S;
    if(remaining<goal*0.25f){
        state=DECEL;
        speed*=remaining/(goal*0.25f);
        if(speed<5)speed=5;
    }
    float step=speed*CONTROL_PERIOD_S;
    float correction=(distance[0]-distance[1])*STRAIGHT_GAIN;
    if(correction>step*0.2f)correction=step*0.2f;
    if(correction< -step*0.2f)correction=-step*0.2f;
    for(unsigned i=0;i<2;i++){
        float target=(step+(i?correction:-correction))*per_mm[i];
        /* 同时检查等待时间与预期计数，低分辨率编码器可跨多个控制拍才产生一条边沿。 */
        if(delta[i]>0){no_progress[i]=0;expected_without_edge[i]=0;}
        else{
            if(no_progress[i]<NO_PROGRESS_TICKS)no_progress[i]++;
            expected_without_edge[i]+=target;
            if(no_progress[i]>=NO_PROGRESS_TICKS && expected_without_edge[i]>=STALL_MIN_EXPECTED_COUNTS){
                stop(LOCKED,STALL);return;
            }
        }
        motor_set(i,pi_update(&pi[i],target,delta[i],true));
    }
}

/* 主循环与离线测试共用这一拍的状态处理，漏拍先锁存，再处理按键。 */
static void service_tick(uint32_t now,uint32_t elapsed,const int32_t delta[2],bool invalid,bool activity,bool button_low)
{
    bool late=elapsed!=1;
    if(late || invalid || activity || delta[0] || delta[1])quiet=0;
    else if(quiet<200)quiet++;
    if(late && moving())stop(LOCKED,DEADLINE);
    bool was_moving=moving();
    button(button_low,now);
    if(was_moving && moving())control(now,delta,invalid);
}

int main(void)
{
    board_init();motor_init();uart_init();pwm_init();motor_standby();
    gpio_input(BUTTON_S2_PORT,BUTTON_S2_PIN,BUTTON_S2_IOMUX,true);
    encoder_init(true);
    if(WHEEL_DIAMETER_MM_LEFT>0)per_mm[0]=COUNTS_PER_WHEEL_REV_LEFT/(3.14159265f*WHEEL_DIAMETER_MM_LEFT);
    if(WHEEL_DIAMETER_MM_RIGHT>0)per_mm[1]=COUNTS_PER_WHEEL_REV_RIGHT/(3.14159265f*WHEEL_DIAMETER_MM_RIGHT);
    EncoderSnapshot last=encoder_snapshot();
    tick_10ms_init();
    uint32_t handled=control_ticks;
    uint32_t last_diagnostic=handled,diagnostic_sequence=0;
    bool debug=true;
    for(;;){
        uint8_t cmd;
        if(uart_get(&cmd)){
            if(cmd=='s' && moving())stop(LOCKED,SERIAL_STOP);
            if(cmd=='g' && moving())heartbeat=control_ticks;
            if(cmd=='d')debug=!debug;
            if(!moving() && (cmd=='1'||cmd=='3'||cmd=='5'))goal=100*(cmd-'0');
        }
        uint32_t now=control_ticks;
        if(now!=handled){
            uint32_t elapsed=now-handled;
            handled=now;
            EncoderSnapshot sample=encoder_snapshot();
            int32_t delta[2]={(int32_t)(sample.raw[0]-last.raw[0]),(int32_t)(sample.raw[1]-last.raw[1])};
            bool invalid=sample.invalid[0]!=last.invalid[0] || sample.invalid[1]!=last.invalid[1];
            bool activity=sample.events!=last.events;
            last=sample;
            service_tick(now,elapsed,delta,invalid,activity,(BUTTON_S2_PORT->DIN31_0&BUTTON_S2_PIN)==0);
            if(now-last_diagnostic>=DIAGNOSTIC_PERIOD_TICKS){
                last_diagnostic=now;
                diagnostic_sequence++;
                log_frame(-17,state,reason,(int32_t)goal,(int32_t)distance[0],(int32_t)distance[1]);
                if(debug){
                    uint32_t pins=ENC_PORT->DIN31_0;
                    log_frame(-18,(pins>>ENC_LEFT_A_BIT)&1,(pins>>ENC_LEFT_B_BIT)&1,
                              (int32_t)sample.raw[0],(int32_t)sample.invalid[0],0);
                    log_frame(-19,(pins>>ENC_RIGHT_A_BIT)&1,(pins>>ENC_RIGHT_B_BIT)&1,
                              (int32_t)sample.raw[1],(int32_t)sample.invalid[1],0);
                }
                log_frame(-20,(int32_t)diagnostic_sequence,(int32_t)log_dropped_frames,(int32_t)now,0,0);
            }
        }
        log_pump();
    }
}
