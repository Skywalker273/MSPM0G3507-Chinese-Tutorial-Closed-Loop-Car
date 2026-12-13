#include "board.h"

void board_init(void)
{
    /* 先复位，再开放寄存器访问；KEY 不是普通开关，不能随意 |=。 */
    GPIOA->GPRCM.RSTCTL=GPIO_RSTCTL_KEY_UNLOCK_W|GPIO_RSTCTL_RESETSTKYCLR_CLR|GPIO_RSTCTL_RESETASSERT_ASSERT;
    GPIOB->GPRCM.RSTCTL=GPIO_RSTCTL_KEY_UNLOCK_W|GPIO_RSTCTL_RESETSTKYCLR_CLR|GPIO_RSTCTL_RESETASSERT_ASSERT;
    GPIOA->GPRCM.PWREN=GPIO_PWREN_KEY_UNLOCK_W|GPIO_PWREN_ENABLE_ENABLE;
    GPIOB->GPRCM.PWREN=GPIO_PWREN_KEY_UNLOCK_W|GPIO_PWREN_ENABLE_ENABLE;
    for(volatile uint32_t i=0;i<32;i++) __NOP(); /* 覆盖官方 POWER_STARTUP_DELAY=16 的等待。 */
    /* 从其他例程调试重载时，时钟可能仍处于HSCLK/LFCLK。
     * 先留足Flash等待，再按官方转移API回SYSOSC；降到32MHz后才取消等待。
     * 不启用PLL、不触碰NONMAIN；SYSCTL实现已随SDK离线提供。 */
    DL_SYSCTL_setFlashWaitState(DL_SYSCTL_FLASH_WAIT_STATE_2);
    DL_SYSCTL_MCLK_SOURCE source=DL_SYSCTL_getMCLKSource();
    if(source==DL_SYSCTL_MCLK_SOURCE_HSCLK){DL_SYSCTL_setMCLKSource(HSCLK,SYSOSC);}
    else if(source==DL_SYSCTL_MCLK_SOURCE_LFCLK){DL_SYSCTL_setMCLKSource(LFCLK,SYSOSC);}
    DL_SYSCTL_setPowerPolicyRUN0SLEEP0();
    DL_SYSCTL_setMCLKDivider(DL_SYSCTL_MCLK_DIVIDER_DISABLE);
    DL_SYSCTL_setSYSOSCFreq(DL_SYSCTL_SYSOSC_FREQ_BASE);
    DL_SYSCTL_setULPCLKDivider(DL_SYSCTL_ULPCLK_DIV_1);
    DL_SYSCTL_setFlashWaitState(DL_SYSCTL_FLASH_WAIT_STATE_0);
    /* SysTick 只计时、不触发中断。24位递减计数器按CPU时钟运行。 */
    SysTick->LOAD=0x00ffffffU;
    SysTick->VAL=0;
    SysTick->CTRL=SysTick_CTRL_CLKSOURCE_Msk|SysTick_CTRL_ENABLE_Msk;
}

void delay_us(uint32_t us)
{
    /* 每段最多10ms，远小于24位计数器在32MHz下约524ms的回绕时间。
     * 这是“至少等待这么久”；函数开销和中断会拉长时间，需用示波器校准。 */
    while(us){
        uint32_t part=us>10000U?10000U:us;
        uint32_t start=SysTick->VAL;
        while(((start-SysTick->VAL)&0x00ffffffU)<part*32U){}
        us-=part;
    }
}
void delay_ms(uint32_t ms){while(ms--)delay_us(1000);}

void gpio_write(GPIO_Regs *port,uint32_t pin,bool high)
{
    /* 采用 TI 在 __GPIO_ERR_06__ 分支中的 DOUTTGL 路线。
     * 只翻转“现在值与目标值不同”的位；不能无条件翻转。
     * 关中断包住读+写，避免CPU中断也写同一组输出时丢更新。DMA不得并写这些位。 */
    uint32_t saved=__get_PRIMASK();
    __disable_irq();
    uint32_t current=port->DOUT31_0;
    port->DOUTTGL31_0=high?((~current)&pin):(current&pin);
    __set_PRIMASK(saved);
}
void gpio_output(GPIO_Regs *port,uint32_t pin,uint32_t pincm,bool high)
{
    port->DOECLR31_0=pin; /* 先高阻，避免配置过程中产生错误脉冲。 */
    gpio_write(port,pin,high); /* 先预装初值，再打开输出。 */
    IOMUX->SECCFG.PINCM[pincm]=IOMUX_PINCM_PC_CONNECTED|1U;
    port->DOESET31_0=pin; /* 本课程选普通标准IO；PA0/PA1不适用推挽假设。 */
}
void gpio_input(GPIO_Regs *port,uint32_t pin,uint32_t pincm,bool pullup)
{
    port->DOECLR31_0=pin;
    IOMUX->SECCFG.PINCM[pincm]=IOMUX_PINCM_PC_CONNECTED|IOMUX_PINCM_INENA_ENABLE|1U|
        (pullup?IOMUX_PINCM_PIPU_ENABLE:0U);
}
void gpio_release(GPIO_Regs *port,uint32_t pin){port->DOECLR31_0=pin;}
void gpio_pull_low(GPIO_Regs *port,uint32_t pin){gpio_write(port,pin,false);port->DOESET31_0=pin;}

void uart_init(void)
{
    /* PA10=PINCM21/UART0_TX；PA11=PINCM22/UART0_RX。默认保留板载XDS110通路。
     * 不设置HDIO的高驱动DRV=1；避免引入数据手册要求的串联电阻条件。 */
    UART0->GPRCM.RSTCTL=UART_RSTCTL_KEY_UNLOCK_W|UART_RSTCTL_RESETSTKYCLR_CLR|UART_RSTCTL_RESETASSERT_ASSERT;
    UART0->GPRCM.PWREN=UART_PWREN_KEY_UNLOCK_W|UART_PWREN_ENABLE_ENABLE;
    delay_us(2);
    IOMUX->SECCFG.PINCM[BOARD_UART_TX_IOMUX]=IOMUX_PINCM_PC_CONNECTED|IOMUX_PINCM21_PF_UART0_TX;
    IOMUX->SECCFG.PINCM[BOARD_UART_RX_IOMUX]=IOMUX_PINCM_PC_CONNECTED|IOMUX_PINCM_INENA_ENABLE|IOMUX_PINCM22_PF_UART0_RX;
    BOARD_UART_TX_PORT->DOESET31_0=BOARD_UART_TX_PIN;
    UART0->CTL0=0; /* UART关闭时配置帧和分频。 */
    UART0->CLKSEL=UART_CLKSEL_BUSCLK_SEL_ENABLE;
    UART0->CLKDIV=0;
    /* 32MHz/(16*9600)=208+21/64。8数据位、无校验、1停止位。 */
    UART0->IBRD=208;
    UART0->FBRD=21;
    UART0->LCRH=UART_LCRH_WLEN_DATABIT8;
    UART0->CTL0=UART_CTL0_ENABLE_ENABLE|UART_CTL0_TXE_ENABLE|UART_CTL0_RXE_ENABLE|UART_CTL0_FEN_ENABLE;
}
bool uart_get(uint8_t *value)
{
    if(UART0->STAT&UART_STAT_RXFE_MASK)return false; /* 空FIFO不能读。 */
    *value=(uint8_t)UART0->RXDATA;
    return true;
}
bool uart_try_put(uint8_t value)
{
    if(UART0->STAT&UART_STAT_TXFF_MASK)return false;
    UART0->TXDATA=value;
    return true;
}
bool uart_put(uint8_t value)
{
    uint32_t start=SysTick->VAL;
    while(!uart_try_put(value)){
        if(((start-SysTick->VAL)&0x00ffffffU)>CPU_HZ/10U)return false;
    }
    return true;
}
void uart_text(const char *text){while(*text){if(!uart_put((uint8_t)*text++))return;}}
void uart_int(int32_t value)
{
    char digits[10];unsigned n=0;
    uint32_t u=value<0?(0U-(uint32_t)value):(uint32_t)value;
    if(value<0)uart_put('-');
    do{digits[n++]=(char)('0'+u%10U);u/=10U;}while(u);
    while(n)uart_put((uint8_t)digits[--n]);
}

void pwm_init(void)
{
    /* TIMG0双通道：PA12/PINCM34=CCP0，PA13/PINCM35=CCP1。
     * 32MHz/1/1/1600=20kHz。先关STBY，再配置PWM。
     * 复杂计数器状态由官方 DriverLib 设置，完整实现随项目离线提供。
     * 对照 dl_timer.c 的 DL_Timer_initPWMMode，可逐句追到 CTRCTL/CCACT/LOAD。 */
    DL_TimerG_reset(TIMG0);DL_TimerG_enablePower(TIMG0);delay_us(2);
    DL_TimerG_ClockConfig clock={.clockSel=DL_TIMER_CLOCK_BUSCLK,.divideRatio=DL_TIMER_CLOCK_DIVIDE_1,.prescale=0};
    DL_TimerG_PWMConfig cfg={.pwmMode=DL_TIMER_PWM_MODE_EDGE_ALIGN,.period=1600,.isTimerWithFourCC=false,.startTimer=DL_TIMER_STOP};
    DL_TimerG_setClockConfig(TIMG0,&clock);
    DL_TimerG_initPWMMode(TIMG0,&cfg);
    DL_TimerG_setCounterControl(TIMG0,DL_TIMER_CZC_CCCTL0_ZCOND,DL_TIMER_CAC_CCCTL0_ACOND,DL_TIMER_CLC_CCCTL0_LCOND);
    for(unsigned i=0;i<2;i++){
        DL_TimerG_setCaptureCompareOutCtl(TIMG0,DL_TIMER_CC_OCTL_INIT_VAL_LOW,DL_TIMER_CC_OCTL_INV_OUT_DISABLED,DL_TIMER_CC_OCTL_SRC_FUNCVAL,i);
        DL_TimerG_setCaptCompUpdateMethod(TIMG0,DL_TIMER_CC_UPDATE_METHOD_ZERO_EVT,i);
        DL_TimerG_setCaptureCompareValue(TIMG0,1600,i);
    }
    DL_TimerG_setCCPDirection(TIMG0,DL_TIMER_CC0_OUTPUT|DL_TIMER_CC1_OUTPUT);
    DL_TimerG_enableClock(TIMG0);
    DL_TimerG_startCounter(TIMG0);
    pwm_force_gpio(0,false);pwm_force_gpio(1,false); /* 0%和100%端点用确定GPIO电平。 */
}
void pwm_force_gpio(unsigned channel,bool high)
{
    if(channel>1)return;
    gpio_output(BOARD_PWMA_PORT,channel?BOARD_PWMB_PIN:BOARD_PWMA_PIN,channel?BOARD_PWMB_IOMUX:BOARD_PWMA_IOMUX,high);
}
void pwm_resume(unsigned channel)
{
    if(channel>1)return;
    IOMUX->SECCFG.PINCM[channel?BOARD_PWMB_IOMUX:BOARD_PWMA_IOMUX]=IOMUX_PINCM_PC_CONNECTED|
        (channel?IOMUX_PINCM35_PF_TIMG0_CCP1:IOMUX_PINCM34_PF_TIMG0_CCP0);
    BOARD_PWMA_PORT->DOESET31_0=channel?BOARD_PWMB_PIN:BOARD_PWMA_PIN;
}
void pwm_write(unsigned channel,uint16_t permille)
{
    if(channel>1)return;
    if(permille==0){pwm_force_gpio(channel,false);return;}
    if(permille>=1000){pwm_force_gpio(channel,true);return;}
    /* 向下计数PWM：高电平区间=period-compare；更新在ZERO边界生效。
     * 第一次恢复复用可能出现一个过渡周期，必须在STBY低时切换控制模式。 */
    DL_TimerG_setCaptureCompareValue(TIMG0,1600U-(1600U*permille)/1000U,channel);
    pwm_resume(channel);
}
void tick_10ms_init(void)
{
    /* TIMG6只做内部控制节拍，无需引脚。32MHz/32/10000=100Hz。 */
    DL_TimerG_reset(TIMG6);DL_TimerG_enablePower(TIMG6);delay_us(2);
    DL_TimerG_ClockConfig clock={.clockSel=DL_TIMER_CLOCK_BUSCLK,.divideRatio=DL_TIMER_CLOCK_DIVIDE_1,.prescale=31};
    DL_TimerG_TimerConfig cfg={.period=9999,.timerMode=DL_TIMER_TIMER_MODE_PERIODIC,.startTimer=DL_TIMER_STOP};
    /* 32MHz/(31+1)=1MHz；10000计数为10ms。 */
    DL_TimerG_setClockConfig(TIMG6,&clock);DL_TimerG_initTimerMode(TIMG6,&cfg);
    DL_TimerG_enableInterrupt(TIMG6,DL_TIMER_INTERRUPT_ZERO_EVENT);
    DL_TimerG_enableClock(TIMG6);NVIC_ClearPendingIRQ(TIMG6_INT_IRQn);NVIC_EnableIRQ(TIMG6_INT_IRQn);
    DL_TimerG_startCounter(TIMG6);
}

/* 此C工程没有C++构造函数；复用TI启动文件时保留这个明确的空初始化入口。 */
void __libc_init_array(void){}
void *memset(void *dst,int value,unsigned long n){unsigned char *p=dst;while(n--)*p++=(unsigned char)value;return dst;}
void *memcpy(void *dst,const void *src,unsigned long n){unsigned char *d=dst;const unsigned char *s=src;while(n--)*d++=*s++;return dst;}
