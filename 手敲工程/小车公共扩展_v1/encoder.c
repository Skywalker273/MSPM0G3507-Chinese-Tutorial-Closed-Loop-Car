#include "car.h"
static volatile uint32_t raw_count[2]={0,0},bad[2]={0,0};
static volatile uint32_t observed_events;
static uint8_t previous[2];static bool use_both=false;
/* oldAB*4+newAB索引。00→01→11→10→00为+1；反向为-1；跨两位为非法。 */
static const int8_t delta[16]={0,1,-1,0, -1,0,0,1, 1,0,0,-1, 0,-1,1,0};
static uint8_t state_of(uint32_t pins,unsigned wheel)
{
    unsigned first=wheel?ENC_RIGHT_A_BIT:ENC_LEFT_A_BIT;
    return (uint8_t)((((pins>>first)&1U)<<1)|((pins>>(first+1U))&1U));
}
void encoder_init(bool both)
{
    use_both=both;
    /* 这些PB为普通数字输入。编码器若是5V推挽，必须先转换至3.3V。
     * 内部上拉只给断线时一个弱默认值；高速开集输出仍按厂家要求用外部上拉。 */
    gpio_input(ENC_PORT,ENC_LEFT_A_PIN,ENC_LEFT_A_IOMUX,true);
    gpio_input(ENC_PORT,ENC_LEFT_B_PIN,ENC_LEFT_B_IOMUX,true);
    if(both){gpio_input(ENC_PORT,ENC_RIGHT_A_PIN,ENC_RIGHT_A_IOMUX,true);gpio_input(ENC_PORT,ENC_RIGHT_B_PIN,ENC_RIGHT_B_IOMUX,true);}
    uint32_t pins=ENC_PORT->DIN31_0;previous[0]=state_of(pins,0);previous[1]=state_of(pins,1);
    ENC_PORT->POLARITY15_0=(ENC_PORT->POLARITY15_0&~(GPIO_POLARITY15_0_DIO14_MASK|GPIO_POLARITY15_0_DIO15_MASK))|
        GPIO_POLARITY15_0_DIO14_RISE_FALL|GPIO_POLARITY15_0_DIO15_RISE_FALL;
    if(both)ENC_PORT->POLARITY31_16=(ENC_PORT->POLARITY31_16&~(GPIO_POLARITY31_16_DIO16_MASK|GPIO_POLARITY31_16_DIO17_MASK))|
        GPIO_POLARITY31_16_DIO16_RISE_FALL|GPIO_POLARITY31_16_DIO17_RISE_FALL;
    uint32_t mask=ENC_LEFT_A_PIN|ENC_LEFT_B_PIN|(both?(ENC_RIGHT_A_PIN|ENC_RIGHT_B_PIN):0U);
    ENC_PORT->CPU_INT.ICLR=mask;ENC_PORT->CPU_INT.IMASK|=mask;
    NVIC_ClearPendingIRQ(GPIOB_INT_IRQn);NVIC_EnableIRQ(GPIOB_INT_IRQn);
}
void GROUP1_IRQHandler(void)
{
    /* 先按TI分组中断入口读取来源，再清GPIOB自身事件。
     * GROUP1并不是GPIOB独享向量；本工程只启用了GPIOB编码器这一个来源。 */
    if(DL_Interrupt_getPendingGroup(DL_INTERRUPT_GROUP_1)!=DL_INTERRUPT_GROUP1_IIDX_GPIOB)return;
    uint32_t mask=ENC_LEFT_A_PIN|ENC_LEFT_B_PIN|(use_both?(ENC_RIGHT_A_PIN|ENC_RIGHT_B_PIN):0U);
    uint32_t pending=ENC_PORT->CPU_INT.MIS&mask;
    if(!pending)return; /* 本工程只启用GPIOB这些组1中断，不抢别的外设事件。 */
    observed_events++; ENC_PORT->CPU_INT.ICLR=pending;
    uint32_t pins=ENC_PORT->DIN31_0; /* 同一次读取同时采样AB，缩短读取间隔。 */
    for(unsigned wheel=0;wheel<(use_both?2U:1U);wheel++){
        uint8_t now=state_of(pins,wheel),old=previous[wheel];
        if((old^now)==3U)bad[wheel]++; /* 不把非法跃迁“猜”成正转或反转。 */
        int step=delta[(old<<2)|now]*(wheel?ENCODER_SIGN_RIGHT:ENCODER_SIGN_LEFT);
        raw_count[wheel]+=(uint32_t)step; /* unsigned按模2^32累加，避免signed溢出UB。 */
        previous[wheel]=now;
    }
}
EncoderSnapshot encoder_snapshot(void)
{
    EncoderSnapshot s;uint32_t saved=__get_PRIMASK();__disable_irq();
    for(unsigned i=0;i<2;i++){s.raw[i]=raw_count[i];s.invalid[i]=bad[i];}
    s.events=observed_events; __set_PRIMASK(saved);return s; /* 一起取走两轮数据，避免采样跨越两次中断。 */
}
