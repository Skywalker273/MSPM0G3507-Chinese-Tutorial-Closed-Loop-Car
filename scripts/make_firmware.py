"""生成教学工程。官方原始工程留在实验工程；这里的修改保留TI许可证。"""
from pathlib import Path
import json, shutil, re
R=Path(__file__).resolve().parents[1]; P=R/'手敲工程'
def project(name,title,main,sources=None,defines=None):
    f=P/name;f.mkdir(exist_ok=True)
    (f/'empty.c').write_text(main.strip()+'\n',encoding='utf8')
    (f/'project.json').write_text(json.dumps(dict(title=title,sources=sources or ['empty.c'],defines=defines or []),ensure_ascii=False,indent=2),encoding='utf8')
    (f/'编译本工程.cmd').write_text('@echo off\r\n"%~dp0..\\..\\runtime\\node.exe" "%~dp0..\\..\\scripts\\build_firmware.mjs" '+name+'\r\npause\r\n',encoding='ascii')

project('gpio_register','GPIO寄存器：PB22板载蓝灯',r'''
#include "board.h"
/* LP-MSPM0G3507 板载蓝灯：PB22 / PINCM50，J5 出厂已接通。 */
#define LED_BLUE_PORT GPIOB
#define LED_BLUE_PIN BIT(22)
#define LED_BLUE_IOMUX IOMUX_PINCM50
int main(void)
{
    board_init();
    /* 板载蓝灯不需要额外接线或改跳帽。初始低电平使LED熄灭。
     * PA0/PA1是开漏型，不能把这个推挽输出配置直接套过去。 */
    gpio_output(LED_BLUE_PORT,LED_BLUE_PIN,LED_BLUE_IOMUX,false);
    while(1){
        gpio_write(LED_BLUE_PORT,LED_BLUE_PIN,true);  /* 高电平供电流，蓝灯亮。 */
        delay_ms(500);
        gpio_write(LED_BLUE_PORT,LED_BLUE_PIN,false); /* 低电平，蓝灯灭。 */
        delay_ms(500);
    }
}
''')
project('uart_bitbang','软件UART：手工发0x55',r'''
#include "board.h"
static void bit_delay(void){delay_us(104);} /* 9600bps标称104.17us；必须用仪器检查实测。 */
static void send_byte(uint8_t value)
{
    gpio_write(GPIOA,BIT(10),false);bit_delay(); /* 起始位=0。 */
    for(unsigned bit=0;bit<8;bit++){
        gpio_write(GPIOA,BIT(10),(value&1U)!=0); /* 先发最低位。 */
        bit_delay();value>>=1;
    }
    gpio_write(GPIOA,BIT(10),true);bit_delay(); /* 停止位=1。 */
}
int main(void)
{
    board_init();gpio_output(GPIOA,BIT(10),IOMUX_PINCM21,true); /* 空闲=高。 */
    while(1){send_byte(0x55);delay_ms(500);} /* 终端应显示ASCII U。 */
}
''')
# uart_register 与 uart_echo 现在是双课教学工程，源码由各自目录维护。
# 重新生成其他示例时不得把第一课改回旧轮询回显，也不得覆盖第二课。
project('uart_irq_ring','UART中断和64字节环形队列',r'''
#include "board.h"
#define CAPACITY 64U
static volatile uint8_t ring[CAPACITY];
static volatile uint32_t head=0,tail=0;
volatile uint32_t dropped=0;
void UART0_IRQHandler(void)
{
    uint8_t value;
    while(uart_get(&value)){
        uint32_t next=(head+1U)&(CAPACITY-1U);
        if(next==tail){dropped++;continue;} /* 满：丢新数据，不能覆盖未读数据。 */
        ring[head]=value;__DMB();head=next; /* 先放数据，再公布新的head。 */
    }
    UART0->CPU_INT.ICLR=UART_CPU_INT_ICLR_RXINT_CLR; /* 清本例启用的RX标志。 */
}
int main(void)
{
    board_init();uart_init();
    /* 关闭FIFO，让每个字符触发接收，初学者先避免半满阈值/超时中断的组合。 */
    UART0->CTL0=0;UART0->LCRH=UART_LCRH_WLEN_DATABIT8;
    UART0->CPU_INT.ICLR=UART_CPU_INT_ICLR_RXINT_CLR;
    UART0->CPU_INT.IMASK=UART_CPU_INT_IMASK_RXINT_SET;
    NVIC_ClearPendingIRQ(UART0_INT_IRQn);NVIC_EnableIRQ(UART0_INT_IRQn);
    UART0->CTL0=UART_CTL0_ENABLE_ENABLE|UART_CTL0_TXE_ENABLE|UART_CTL0_RXE_ENABLE;
    while(1){
        if(tail!=head){uint8_t value=ring[tail];if(uart_try_put(value)){__DMB();tail=(tail+1U)&(CAPACITY-1U);}}
    }
}
''')
project('i2c_bitbang','软件I2C：0x48写入0x55',r'''
#include "board.h"
#define SCL BIT(2)
#define SDA BIT(3)
volatile int transaction_result=0;
static void half_period(void){delay_us(5);} /* 约100kHz上限；实际频率因软件开销而更低。 */
static bool scl_high(void)
{
    gpio_release(GPIOB,SCL); /* “1”=释放；不允许推挽拉高。外部4.7k上拉到3.3V。 */
    uint32_t start=SysTick->VAL;
    while(!(GPIOB->DIN31_0&SCL)){
        if(((start-SysTick->VAL)&0xffffffU)>32000U)return false; /* 1ms拉伸超时。 */
    }
    return true;
}
static bool start(void)
{
    gpio_release(GPIOB,SDA);if(!scl_high()){return false;}
    half_period();
    if(!(GPIOB->DIN31_0&SDA))return false; /* 总线忙或SDA被拉住。 */
    gpio_pull_low(GPIOB,SDA);half_period();gpio_pull_low(GPIOB,SCL);return true;
}
static bool stop(void)
{
    gpio_pull_low(GPIOB,SDA);half_period();if(!scl_high())return false;
    half_period();gpio_release(GPIOB,SDA);half_period();return true;
}
static bool write_byte(uint8_t value)
{
    for(unsigned bit=0;bit<8;bit++){
        if(value&0x80U)gpio_release(GPIOB,SDA);else gpio_pull_low(GPIOB,SDA);
        half_period();if(!scl_high()){return false;}
    half_period();
        gpio_pull_low(GPIOB,SCL);value<<=1; /* I2C高位先发。 */
    }
    gpio_release(GPIOB,SDA);half_period(); /* 第9拍交给接收方ACK。 */
    if(!scl_high()){return false;}
    half_period();
    bool ack=(GPIOB->DIN31_0&SDA)==0;
    gpio_pull_low(GPIOB,SCL);return ack;
}
int main(void)
{
    board_init();uart_init();
    /* GPIO输入保留DIN采样；需要“输出0”时才打开DOE，以此模拟开漏。 */
    gpio_input(GPIOB,SCL,IOMUX_PINCM15,false);gpio_input(GPIOB,SDA,IOMUX_PINCM16,false);
    while(1){
        bool ok=start();
        if(ok)ok=write_byte((0x48U<<1)|0U); /* 7位地址0x48，线上地址字节0x90。 */
        if(ok)ok=write_byte(0x55);
        bool stopped=stop();
        transaction_result=(ok&&stopped)?1:-1;
        uart_text(transaction_result==1?"I2C ACK 55\r\n":"I2C NACK/BUS TIMEOUT\r\n");
        delay_ms(500);
    }
}
''')
project('i2c_target_register','I2C寄存器目标机0x48',r'''
#include "board.h"
volatile uint8_t last_received=0;
volatile uint32_t received_count=0;
int main(void)
{
    board_init();uart_init();
    I2C1->GPRCM.RSTCTL=I2C_RSTCTL_KEY_UNLOCK_W|I2C_RSTCTL_RESETSTKYCLR_CLR|I2C_RSTCTL_RESETASSERT_ASSERT;
    I2C1->GPRCM.PWREN=I2C_PWREN_KEY_UNLOCK_W|I2C_PWREN_ENABLE_ENABLE;delay_us(2);
    IOMUX->SECCFG.PINCM[IOMUX_PINCM15]=IOMUX_PINCM_PC_CONNECTED|IOMUX_PINCM_INENA_ENABLE|IOMUX_PINCM_HIZ1_ENABLE|IOMUX_PINCM15_PF_I2C1_SCL;
    IOMUX->SECCFG.PINCM[IOMUX_PINCM16]=IOMUX_PINCM_PC_CONNECTED|IOMUX_PINCM_INENA_ENABLE|IOMUX_PINCM_HIZ1_ENABLE|IOMUX_PINCM16_PF_I2C1_SDA;
    I2C1->CLKSEL=I2C_CLKSEL_BUSCLK_SEL_ENABLE;I2C1->CLKDIV=0;
    /* 不把SCL/SDA设为GPIO推挽输出；I2C外设管理开漏。双板共用一组上拉。 */
    I2C1->SLAVE.SOAR=I2C_SOAR_OAREN_ENABLE|0x48U;
    I2C1->SLAVE.SCTR=I2C_SCTR_ACTIVE_ENABLE;
    while(1){
        if(!(I2C1->SLAVE.SFIFOSR&I2C_SFIFOSR_RXFIFOCNT_MASK))continue;
        last_received=(uint8_t)I2C1->SLAVE.SRXDATA;received_count++;
        uart_text("RX=");uart_int(last_received);uart_text("\r\n");
    }
}
''')
project('spi_bitbang','软件SPI Mode0：PB8短接PB7自环',r'''
#include "board.h"
#define CS BIT(6)
#define MISO BIT(7)
#define MOSI BIT(8)
#define SCLK BIT(9)
volatile uint8_t received;
static uint8_t transfer(uint8_t tx)
{
    uint8_t rx=0;
    gpio_write(GPIOB,CS,false); /* 片选低有效，在第一个时钟之前建立。 */
    for(unsigned bit=0;bit<8;bit++){
        gpio_write(GPIOB,MOSI,(tx&0x80U)!=0);delay_us(5); /* 低电平半拍改变数据。 */
        gpio_write(GPIOB,SCLK,true);delay_us(5); /* Mode0上升沿采样。 */
        rx=(uint8_t)((rx<<1)|((GPIOB->DIN31_0&MISO)?1U:0U));
        gpio_write(GPIOB,SCLK,false);tx<<=1;
    }
    delay_us(5);gpio_write(GPIOB,CS,true);return rx;
}
int main(void)
{
    board_init();uart_init();
    gpio_output(GPIOB,CS,IOMUX_PINCM23,true);
    gpio_input(GPIOB,MISO,IOMUX_PINCM24,false);
    gpio_output(GPIOB,MOSI,IOMUX_PINCM25,false);
    gpio_output(GPIOB,SCLK,IOMUX_PINCM26,false);
    while(1){received=transfer(0x5a);uart_text("SPI RX=");uart_int(received);uart_text("\r\n");delay_ms(500);}
}
''')

# 单字符软件接收：位中心采样，不宣称具备硬件UART的抗噪/连续流能力。
tx_source=(P/'uart_bitbang/empty.c').read_text(encoding='utf8').split('int main(void)',1)[0]
project('uart_bitbang_echo','软件UART位中心接收与单字节回显',tx_source+r'''
volatile uint32_t good_frames=0,frame_errors=0;
static int receive_byte(uint8_t *value)
{
    if(GPIOA->DIN31_0&BIT(11))return 0; /* 空闲高，尚无起始沿。 */
    delay_us(52); /* 半位后确认起始仍为低，抑制短毛刺。 */
    if(GPIOA->DIN31_0&BIT(11))return -1;
    uint8_t data=0;
    for(unsigned bit=0;bit<8;bit++){
        delay_us(104); /* 第一数据采样在起始后约1.5位，之后间隔一位。 */
        if(GPIOA->DIN31_0&BIT(11))data|=(uint8_t)(1U<<bit);
    }
    delay_us(104); /* 停止位中心应为高。 */
    if(!(GPIOA->DIN31_0&BIT(11)))return -1;
    *value=data;return 1;
}
int main(void)
{
    board_init();
    gpio_output(GPIOA,BIT(10),IOMUX_PINCM21,true);
    gpio_input(GPIOA,BIT(11),IOMUX_PINCM22,true);
    while(1){
        uint8_t data;int status=receive_byte(&data);
        if(status==1){good_frames++;send_byte(data);}
        else if(status<0)frame_errors++;
        /* 发送期间无法同时采接收，因此只测试单字符、间隔>=10ms。
         * 连续数据请转到硬件UART中断/DMA课程，不能靠此例承诺无丢字节。 */
    }
}
''')

# 一块LaunchPad：PB2/PB3软件控制机，用两根跳线连接同芯片I2C0硬件目标。
i2c_source=(P/'i2c_bitbang/empty.c').read_text(encoding='utf8').split('int main(void)',1)[0]
project('i2c_one_board','一块板完成I2C写入、重复起始和读回',i2c_source+r'''
static bool read_byte(uint8_t *value,bool ack)
{
    uint8_t data=0;gpio_release(GPIOB,SDA);
    for(unsigned bit=0;bit<8;bit++){
        half_period();if(!scl_high())return false;
        half_period();data=(uint8_t)((data<<1)|((GPIOB->DIN31_0&SDA)?1U:0U));
        gpio_pull_low(GPIOB,SCL);
    }
    if(ack)gpio_pull_low(GPIOB,SDA);else gpio_release(GPIOB,SDA); /* 最后一字节NACK。 */
    half_period();if(!scl_high())return false;
    half_period();gpio_pull_low(GPIOB,SCL);gpio_release(GPIOB,SDA);*value=data;return true;
}
static void target_init(void)
{
    I2C0->GPRCM.RSTCTL=I2C_RSTCTL_KEY_UNLOCK_W|I2C_RSTCTL_RESETSTKYCLR_CLR|I2C_RSTCTL_RESETASSERT_ASSERT;
    I2C0->GPRCM.PWREN=I2C_PWREN_KEY_UNLOCK_W|I2C_PWREN_ENABLE_ENABLE;delay_us(2);
    /* PA31=SCL/PINCM6；PA28=SDA/PINCM3。HIZ1明确使外设输出高时变高阻。 */
    IOMUX->SECCFG.PINCM[IOMUX_PINCM6]=IOMUX_PINCM_PC_CONNECTED|IOMUX_PINCM_INENA_ENABLE|IOMUX_PINCM_HIZ1_ENABLE|IOMUX_PINCM6_PF_I2C0_SCL;
    IOMUX->SECCFG.PINCM[IOMUX_PINCM3]=IOMUX_PINCM_PC_CONNECTED|IOMUX_PINCM_INENA_ENABLE|IOMUX_PINCM_HIZ1_ENABLE|IOMUX_PINCM3_PF_I2C0_SDA;
    I2C0->CLKSEL=I2C_CLKSEL_BUSCLK_SEL_ENABLE;I2C0->CLKDIV=0;
    I2C0->SLAVE.SOAR=I2C_SOAR_OAREN_ENABLE|0x48U;
    I2C0->SLAVE.SCTR=I2C_SCTR_ACTIVE_ENABLE;
}
int main(void)
{
    board_init();uart_init();target_init();
    gpio_input(GPIOB,SCL,IOMUX_PINCM15,false);gpio_input(GPIOB,SDA,IOMUX_PINCM16,false);
    while(1){
        I2C0->SLAVE.STXDATA=0xa5; /* 提前准备读回字节，目标硬件自动移位/ACK。 */
        uint8_t received=0,stored=0;
        bool ok=start();
        if(ok)ok=write_byte(0x90); /* 0x48写地址。 */
        if(ok)ok=write_byte(0x55);
        if(ok)ok=start(); /* 无STOP，直接Repeated START。 */
        if(ok)ok=write_byte(0x91); /* 0x48读地址。 */
        if(ok)ok=read_byte(&received,false); /* 一个字节后NACK。 */
        bool stopped=stop();
        if(I2C0->SLAVE.SFIFOSR&I2C_SFIFOSR_RXFIFOCNT_MASK)stored=(uint8_t)I2C0->SLAVE.SRXDATA;
        transaction_result=(ok&&stopped&&stored==0x55&&received==0xa5)?1:-1;
        uart_text("I2C stored=");uart_int(stored);uart_text(" read=");uart_int(received);
        uart_text(transaction_result==1?" PASS\r\n":" FAIL\r\n");delay_ms(500);
    }
}
''')

# 完整官方配置与主程序复制到教学目录；版权保留；构建无需再找未给出的初始化。
official={
 'rgb_toggle':'gpio_toggle_output','pwm_scope':'timx_timer_mode_pwm_edge_sleep',
 'systick_ticks':'systick_periodic_timer',
 'adc_reference':'adc12_single_conversion_vref_internal',
 'spi_register':'spi_controller_internal_loopback_poll','spi_controller':'spi_controller_echo_interrupts',
 'spi_target':'spi_peripheral_echo_interrupts','i2c_controller':'i2c_controller_rw_multibyte_fifo_poll',
 'i2c_repeat_start':'i2c_controller_rw_repeated_start_fifo_interrupts','i2c_target':'i2c_target_rw_multibyte_fifo_poll',
 'uart_dma':'uart_rx_multibyte_fifo_dma_interrupts','dma_block':'dma_block_transfer',
 'power_stop':'sysctl_power_policy_sleep_to_stop','wwdt_healthy':'wwdt_window_mode_periodic_reset',
 'wwdt_early':'wwdt_window_mode_periodic_reset','wwdt_late':'wwdt_window_mode_periodic_reset',
 'can_loopback':'mcan_loopback','can_bus':'mcan_single_message_tx',
 'adc_poll':'adc12_single_conversion','adc_timer':'adc12_triggered_by_timer_event',
 'dac_voltage':'dac12_fixed_voltage_vref_internal','clock_pll':'sysctl_mclk_syspll',
 'timer_capture':'timx_timer_mode_capture_duty_and_period','qei_hardware':'timg_qei_mode',
 'gpio_interrupt':'gpio_input_capture','timer_periodic':'timx_timer_mode_periodic_sleep',
 'flash_write':'flashctl_multiple_size_write','comparator':'comp_lp_dac_vref_internal','opa_buffer':'opa_general_purpose_rri',
}
API_HELP={
 'DL_GPIO_reset':'复位GPIO寄存器；下一步仍需使能电源访问并等待启动。',
 'DL_GPIO_enablePower':'开放本端口寄存器访问，按官方要求等待电源启动。',
 'DL_GPIO_initDigitalOutput':'连接GPIO复用；初值与输出使能由后续语句分别设置。',
 'DL_GPIO_initDigitalInputFeatures':'开启输入通路并选择上下拉；按键电平要与实际电路对应。',
 'DL_GPIO_initPeripheralInputFunctionFeatures':'连接外设输入；I2C还需HiZ/开漏配置，不能当推挽。',
 'DL_GPIO_initPeripheralOutputFunction':'把输出交给选定外设；仍需外设时钟、模式和使能。',
 'DL_GPIO_enableHiZ':'输出逻辑高时进入高阻，和外部上拉一起形成I2C开漏。',
 'DL_GPIO_clearPins':'输出锁存写低；LED是否亮取决于板上极性。',
 'DL_GPIO_setPins':'输出锁存写高；PA0/PA1开漏脚只释放，必须有上拉。',
 'DL_GPIO_enableOutput':'设置DOE允许驱动；确认没有并接外部推挽输出。',
 'DL_GPIO_togglePins':'只翻转掩码指定的位，不影响同端口其他位。',
 'DL_DMA_setSrcAddr':'装入DMA源起始地址；是否递增由通道配置决定。',
 'DL_DMA_setDestAddr':'装入目标起始地址；核对数组空间、对齐和缓冲区所有权。',
 'DL_DMA_setTransferSize':'传输数量按数据项计数，不能未经换算就当字节数。',
 'DL_DMA_enableChannel':'地址、数量、宽度和触发源就绪后，才允许通道工作。',
 'DL_DMA_startTransfer':'软件触发搬运；外设触发工程则由相应外设事件启动。',
 'NVIC_EnableIRQ':'开启CPU侧中断；外设IMASK和清pending是不同步骤。',
 'DL_SYSCTL_disableSleepOnExit':'中断返回后继续主循环，给主循环处理结果的机会。',
 'DL_SYSCTL_setSYSOSCFreq':'设置内部系统振荡器工作点；改变后要重新核对所有外设时序。',
 'DL_TimerG_setClockConfig':'选计数时钟源、分频和预分频；先算真实计数频率。',
 'DL_TimerG_initTimerMode':'设置计数模式和LOAD；向下计数周期一般为(LOAD+1)/计数频率。',
 'DL_TimerG_initPWMMode':'配置PWM事件动作；本快照边沿对齐模式将LOAD设为period-1。',
 'DL_TimerG_enableInterrupt':'开定时器外设侧事件中断；NVIC还需单独使能。',
 'DL_TimerG_startCounter':'配置完成后才启动计数。断点暂停行为需独立核对。',
 'DL_ADC12_enableConversions':'允许ADC转换，随后才可软件触发或等待硬件触发。',
 'DL_ADC12_startConversion':'启动软件触发的一次转换；结果要等完成标志。',
 'DL_ADC12_getMemResult':'从结果存储寄存器取样；电压换算还需位宽与参考电压。',
 'DL_UART_receiveData':'读取接收数据会消费FIFO中的一项；先确认非空。',
 'DL_UART_transmitDataBlocking':'阻塞等待可发送；强实时主循环不能随意用它发送长日志。',
 'DL_I2C_startControllerTransfer':'提交地址、方向和长度的一笔I2C事务；成功与否看状态/事件。',
 'DL_I2C_getControllerStatus':'读取忙、错误等状态；这不是读取收到的数据。',
 'DL_SPI_transmitData8':'提交一个8位数据项；SPI同时也会产生接收数据。',
 'DL_SPI_receiveData8':'取接收FIFO数据；不能长期只发不收导致溢出。',
 'DL_WWDT_initWatchdogMode':'一次性设置看门狗周期与闭窗；口令/写保护须按TRM。',
 '__WFE':'等待事件；醒来后仍要检查共享标志，不把唤醒当完成证明。',
 '__WFI':'等待中断；低功耗模式与时钟是否关闭由SYSCTL策略决定。',
 '__BKPT':'这里是有意的调试断点，通常用于观察验收结果，不是程序死循环。',
}
for name,ex in official.items():
    src=R/'实验工程'/ex;dest=P/name;dest.mkdir(exist_ok=True)
    entry_files=[]
    for file in src.glob('*'):
        if not(file.is_file() and file.suffix in ['.c','.h','.syscfg','.md']):continue
        is_entry=file.suffix=='.c' and file.name!='ti_msp_dl_config.c' and re.search(r'(?m)^\s*(?:int|void)\s+main\s*\(',file.read_text(encoding='utf8'))
        target='empty.c' if is_entry else file.name
        if is_entry:entry_files.append(file.name)
        shutil.copy2(file,dest/target)
    if len(entry_files)!=1:raise RuntimeError(f'{name}: expected one application entry, found {entry_files}')
    old_entry=dest/entry_files[0]
    if old_entry.name!='empty.c' and old_entry.exists():old_entry.unlink()
    mains=[p for p in dest.glob('*.c') if p.name!='ti_msp_dl_config.c']
    names=['empty.c']+[p.name for p in mains if p.name!='empty.c']+['ti_msp_dl_config.c']
    meta=dict(title=name,sources=names,defines=[],officialExample=ex,modifications=['增加中文逐句注释与本地GNU构建；保留TI原始许可证'])
    if name=='flash_write':
        # 原例程擦写0x1000所在扇区；本教学链接器把应用限制在前4KiB。
        linker=(P/'公共/mspm0g3507.ld').read_text(encoding='utf8').replace('LENGTH = 128K','LENGTH = 4K')
        (dest/'application.ld').write_text(linker,encoding='utf8')
        meta['linker']='application.ld';meta['modifications']+=['应用Flash限制为0x0000～0x0FFF；0x1000实验擦写区不参与代码链接']
    if name in ['wwdt_early','wwdt_late']:
        file=dest/'ti_msp_dl_config.h';t=file.read_text(encoding='utf8')
        # 使用LFCLK/33=992.97Hz的原始定时器，period定义为load值。
        import re
        replacement='49' if name=='wwdt_early' else '694'
        cfg=dest/'wwdt_window_mode_periodic_reset.syscfg'
        cfg.write_text(cfg.read_text(encoding='utf8').replace('TIMER1.timerPeriod        = "300 ms";', 'TIMER1.timerPeriod        = "'+('50' if name=='wwdt_early' else '700')+' ms";'),encoding='utf8')
        t,n=re.subn(r'(#define\s+TIMER_0_INST_LOAD_VALUE\s+)\(?(297)(?:U|UL)?\)?',r'\g<1>('+replacement+'U)',t)
        if n!=1:raise RuntimeError('WWDT load macro not found')
        file.write_text(t,encoding='utf8');meta['modifications']+=['timer load='+replacement+'; healthy load=297; actual LFCLK nominal32768/33Hz']
    for file in mains:
        t=file.read_text(encoding='utf8')
        if name.startswith('wwdt_'):
            t=t.replace('DL_WWDT_restart(WWDT0_INST);','WWDT0_INST->WWDTCNTRST = 0x000000A7U; /* 32位写一次，只重启WWDT计数，不是复位MCU。 */')
        file.write_text(t,encoding='utf8')
    for file in dest.glob('*.c'):
        lines=[]
        for line in file.read_text(encoding='utf8').splitlines():
            hit=next((key for key in API_HELP if re.match(r'\s*(?:(?:[A-Za-z_]\w*\s+)?[A-Za-z_]\w*\s*=\s*)?'+re.escape(key)+r'\s*\(',line)),None)
            if hit:
                label='生成代码阅读提示' if file.name=='ti_msp_dl_config.c' else '手敲提示'
                lines.append(line[:len(line)-len(line.lstrip())]+'/* '+label+'：'+API_HELP[hit]+' */')
            lines.append(line)
        file.write_text('\n'.join(lines)+'\n',encoding='utf8')
    (dest/'project.json').write_text(json.dumps(meta,ensure_ascii=False,indent=2),encoding='utf8')
    (dest/'编译本工程.cmd').write_text('@echo off\r\n"%~dp0..\\..\\runtime\\node.exe" "%~dp0..\\..\\scripts\\build_firmware.mjs" '+name+'\r\npause\r\n',encoding='ascii')

for stage in range(1,17):
    name=f'car{stage:02}'
    project(name,f'MG310小车第{stage}关',f'#define CAR_STAGE {stage}\n#include "../小车公共/car_app.c"',
        sources=['empty.c','../小车公共/motor.c','../小车公共/encoder.c','../小车公共/controller.c','../小车公共/logger.c'],
        defines=[])
print('教学工程生成完成',len(list(P.glob('*/project.json'))))
