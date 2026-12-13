#include "car.h"
/* 非阻塞发送。绝不在GPIO/定时器ISR里printf，也不让9600串口拖慢10ms控制。 */
static uint8_t queue[256];static uint32_t head=0,tail=0;
volatile uint32_t log_dropped_frames;
static unsigned decimal(char *out,int32_t v)
{
    char temp[10];unsigned n=0,k=0;uint32_t u=v<0?0U-(uint32_t)v:(uint32_t)v;
    if(v<0){out[k++]='-';}
    do{temp[n++]=(char)('0'+u%10U);u/=10U;}while(u);
    while(n){out[k++]=temp[--n];}
    return k;
}
void log_frame(int32_t left,int32_t right,int32_t invalid,int32_t status,int32_t output_left,int32_t output_right)
{
    char line[96];unsigned n=0;int32_t values[6]={left,right,invalid,status,output_left,output_right};
    for(unsigned i=0;i<6;i++){n+=decimal(line+n,values[i]);line[n++]=i==5?'\r':',';}
    line[n++]='\n';
    if(255U-((head-tail)&255U)<n){log_dropped_frames++;return;} /* 丢整帧并累计，后续诊断可见。 */
    for(unsigned i=0;i<n;i++){queue[head]=(uint8_t)line[i];head=(head+1U)&255U;}
}
void log_pump(void){if(tail!=head&&uart_try_put(queue[tail]))tail=(tail+1U)&255U;}
