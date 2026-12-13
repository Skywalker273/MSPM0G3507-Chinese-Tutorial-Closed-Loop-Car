"""逐课手敲清单。只描述已经存在的工程，不改课程 ID、步骤或学习记录。

清单分三栏，目的只有一个：把"值得你亲手打一遍"和"工具已经替你生成好"分开。

  本课新敲      new     真正要你从空白处打出来的语句；行锚点指向真实行号。
  照抄生成      copy    许可证头、include、SYSCFG_DL_init()、外设参数初始化、
                        引脚 PINCM 常量、SysTick/NVIC 样板。整段复制，不考默写。
  只读懂        read    生成宏名（*_INST / *_PIN / *_IRQHandler / CHAN_ID）、
                        ISR 分派骨架、等待循环、有意断点。要认得，不要背。

行锚点用"源码片段"声明，构建时自动解析成真实行号；片段必须在该文件里
唯一出现，找不到或出现多次就直接报错，绝不允许清单和源码悄悄脱节。
"""
from pathlib import Path
import json
import re

from handwrite_notes import LINE_NOTES


ROOT = Path(__file__).resolve().parents[1]
PROJECTS = ROOT / '手敲工程'
WINDOW = 2                                   # 逐行注释版的上下文宽度：锚点前后各 2 行
STRUCTURAL = re.compile(r'^[\s{}();]*$')      # 纯结构行不要求注释


def task(file, symbols, instruction, core=(), measure=False):
    return dict(file=file, symbols=symbols.split(), instruction=instruction,
                core=list(core), measure=measure)


# 这里按教学先后列出“本课第一次动手写/改”的部分。同一源文件在后续课
# 可以再次出现，但说明会指明本次只改哪一段；完整底稿始终保留其他实现。
TASKS = {
    'z01': [task('公共/board.h', 'BIT CPU_HZ', '先声明位掩码、时钟常量及本课用到的函数接口；其他接口由完整底稿提供。'),
            task('公共/board.c', 'board_init delay_us delay_ms gpio_write gpio_output', '依次写端口复位/供电、SysTick 延时、GPIO 写值、先预装初值再开输出。',
                 core=['port->DOUTTGL31_0=high?((~current)&pin):(current&pin);',
                       'port->DOECLR31_0=pin; /* 先高阻，避免配置过程中产生错误脉冲。 */', 'SysTick->LOAD=0x00ffffffU;']),
            task('gpio_register/empty.c', 'LED_BLUE_PORT LED_BLUE_PIN LED_BLUE_IOMUX main', '最后写三个引脚宏和 main 的初始化、亮灭与延时。',
                 core=['gpio_output(LED_BLUE_PORT,LED_BLUE_PIN,LED_BLUE_IOMUX,false);'])],
    'f07': [task('rgb_toggle/empty.c', 'DELAY main', '在 SysConfig 给四个 GPIO 信号命名；C 文件只写延时常量和 main，直接调用生成宏。保留 TI 许可证。',
                 core=['delay_cycles(DELAY);', 'GPIO_LEDS_LED_BLUE_PIN | GPIO_LEDS_LED_RGB_RED_PIN |'])],
    'u02': [task('uart_register/uart0_basic.h', 'UART0_BasicInit UART0_BasicSend', '先写两个对外函数声明和包含保护。'),
            task('uart_register/uart0_basic.c', 'UART0_BasicInit UART0_BasicSend', '再写 UART0 初始化和有界等待发送。',
                 core=['UART0->IBRD = 208;', 'if (((start - SysTick->VAL) & 0x00ffffffU) > CPU_HZ / 10U)']),
            task('uart_register/empty.c', 'main', '调用底层函数，每 500 ms 发出字符 U，并记录成功/超时次数。')],
    'f08': [task('公共/board.h', 'gpio_input uart_init uart_get uart_try_put uart_put', '先为本课用到的公共函数补接口声明；不能直接套用 u02 的函数名。'),
            task('公共/board.c', 'gpio_input uart_init uart_get uart_try_put uart_put', '本课公共串口接口与 u02 的 UART0_BasicInit/Send 不是同一套；逐个写接收、发送及 S2 输入。',
                 core=['if(UART0->STAT&UART_STAT_RXFE_MASK)return false;', 'if(UART0->STAT&UART_STAT_TXFF_MASK)return false;',
                       'IOMUX_PINCM_PC_CONNECTED|IOMUX_PINCM_INENA_ENABLE|1U|']),
            task('uart_echo/empty.c', 'button_pressed send_char send_text send_uint32 reply_button_state handle_byte main', '先写单字节回显，再加 ? 命令读取 S2/PB21 和计数。',
                 core=['return (S2_PORT->DIN31_0 & S2_PIN) == 0U;', "if (received == (uint8_t)'?') reply_button_state();"])],
    'u01': [task('uart_bitbang/empty.c', 'bit_delay send_byte main', '复用已有 GPIO/延时底座；按起始位、最低位先发、停止位的顺序手敲。',
                 core=['gpio_write(GPIOA,BIT(10),false);bit_delay(); /* 起始位=0。 */',
                       'gpio_write(GPIOA,BIT(10),(value&1U)!=0); /* 先发最低位。 */'])],
    'u04': [task('uart_bitbang_echo/empty.c', 'receive_byte main', '在已会发送的基础上增加起始确认、位中心采样和停止位检查；完整底稿中的发送函数保留。',
                 core=['delay_us(52); /* 半位后确认起始仍为低，抑制短毛刺。 */',
                       'if(!(GPIOA->DIN31_0&BIT(11)))return -1;'])],
    'c01': [],  # u02 同一工程，专门观察 FIFO 状态，不重敲另一套驱动。
    'u03': [task('uart_irq_ring/empty.c', 'UART0_IRQHandler main', '写 ISR 入队、满队列统计，以及主循环确认发送后再出队。',
                 core=['if(next==tail){dropped++;continue;} /* 满：丢新数据，不能覆盖未读数据。 */',
                       'UART0->CPU_INT.ICLR=UART_CPU_INT_ICLR_RXINT_CLR; /* 清本例启用的RX标志。 */'])],
    'i01': [task('公共/board.h', 'gpio_release gpio_pull_low', '先声明开漏总线的两个底层动作。'),
            task('公共/board.c', 'gpio_release gpio_pull_low', '给开漏总线写“拉低”和“释放”两个动作；释放不是推挽写高。',
                 core=['void gpio_release(GPIO_Regs *port,uint32_t pin){port->DOECLR31_0=pin;}']),
            task('i2c_bitbang/soft_i2c.h', 'I2C_OK I2C_TIMEOUT I2C_NACK SoftI2C_Init SoftI2C_Probe', '先写错误码及本课用到的初始化、地址探测声明；寄存器读写声明留在完整底稿。'),
            task('i2c_bitbang/soft_i2c.c', 'half_period release_scl_and_wait start_condition stop_condition write_byte finish SoftI2C_Init SoftI2C_Probe', '按半周期、START、8 位发送、第 9 拍 ACK、STOP 的顺序写；未学的读寄存器函数先保留完整底稿。',
                 core=['if (((begin - SysTick->VAL) & 0x00ffffffU) >= 32000U)', 'bool ack = (GPIOB->DIN31_0 & SDA) == 0;',
                       'gpio_pull_low(GPIOB, SDA); /* SCL高时SDA从高到低：START。 */']),
            task('i2c_bitbang/empty.c', 'main', '先探测器件地址并检查 ACK；本课不读取六轴数据。')],
    'i02': [task('i2c_one_board/soft_i2c.h', 'SoftI2C_WriteReg SoftI2C_ReadRegs', '在原有软 I²C 接口上补两个寄存器读写声明。'),
            task('i2c_one_board/soft_i2c.c', 'read_byte SoftI2C_WriteReg SoftI2C_ReadRegs', '沿用 i01 已写的起止与 ACK；补读字节、寄存器写入和重复起始读取。',
                 core=['if (acknowledge) gpio_pull_low(GPIOB, SDA);', 'if (result == I2C_OK) result = start_condition(); /* 没有STOP，重复起始。 */']),
            task('i2c_one_board/mpu6050.h', 'MPU6050_ADDRESS7 MPU6050_Raw MPU6050_ReadID MPU6050_Init MPU6050_ReadRaw', '先写地址、原始数据结构和三个传感器函数声明；AD0 电平决定地址。'),
            task('i2c_one_board/mpu6050.c', 'signed_pair MPU6050_ReadID MPU6050_Init MPU6050_ReadRaw', '在独立的传感器 .c 中封装 ID、唤醒和六轴原始值读取。',
                 core=['uint16_t bits = (uint16_t)(((uint16_t)high << 8) | low);']),
            task('i2c_one_board/empty.c', 'main', '按先 ID、后初始化、再采样的顺序打印真实数据。')],
    'c03': [task('i2c_controller/hard_i2c.h', 'HardI2C_Init HardI2C_WriteReg HardI2C_ReadRegs', '先给硬件 I²C 轮询驱动写接口与返回值约定。'),
            task('i2c_controller/hard_i2c.c', 'error_from_flags wait_ready wait_flag clear_transfer recover HardI2C_Init HardI2C_WriteReg HardI2C_ReadRegs', '这是硬件 I²C 轮询驱动；先在 SysConfig 配外设，再写传输、错误判定和恢复。',
                 core=['DL_I2C_CONTROLLER_STOP_DISABLE, DL_I2C_CONTROLLER_ACK_DISABLE);',
                       'DL_I2C_CONTROLLER_STOP_ENABLE, DL_I2C_CONTROLLER_ACK_DISABLE);',
                       'if (flags & DL_I2C_INTERRUPT_CONTROLLER_NACK) return I2C_NACK;']),
            task('i2c_controller/mpu6050.h', 'MPU6050_ADDRESS7 MPU6050_Raw MPU6050_ReadID MPU6050_Init MPU6050_ReadRaw', '沿用传感器数据结构，核对本课硬件总线接口。'),
            task('i2c_controller/mpu6050.c', 'signed_pair MPU6050_ReadID MPU6050_Init MPU6050_ReadRaw', '传感器业务接口类似 i02，但底层换成 HardI2C；逐行核对返回值。',
                 core=['uint16_t bits = (uint16_t)(((uint16_t)high << 8) | low);']),
            task('i2c_controller/empty.c', 'main', '本课只读取并核对 WHO_AM_I；六轴数据读取留到 c04。')],
    'c04': [task('i2c_repeat_start/hard_i2c.c', 'drain_rx_fifo I2C_INST_IRQHandler prepare_transfer wait_done wait_idle recover HardI2C_Init HardI2C_WriteReg HardI2C_ReadRegs', '头文件接口沿用 c03；本课实现换成中断/FIFO/重复起始版，不能按文件名覆盖照搬轮询版。',
                 core=['I2C_INST_IRQHandler(void)', 'DL_I2C_CONTROLLER_STOP_DISABLE']),
            task('i2c_repeat_start/empty.c', 'main', '用本工程的中断版接口读取多个寄存器。')],
    's01': [task('spi_bitbang/soft_spi.h', 'SoftSPI_Init SPI_Begin SPI_TransferByte SPI_End', '先声明四个软件 SPI 事务入口。'),
            task('spi_bitbang/soft_spi.c', 'SoftSPI_Init SPI_Begin SPI_TransferByte SPI_End', '按 Mode 0 手写 CS、时钟和最高位先发，同时逐位采 MISO。',
                 core=['rx = (uint8_t)((rx << 1) | ((GPIOB->DIN31_0 & MISO) ? 1U : 0U));']),
            task('spi_bitbang/w25q64.h', 'W25Q64_Id W25Q64_ReadJedecId', '给 JEDEC ID 数据和读取函数写独立器件接口。'),
            task('spi_bitbang/w25q64.c', 'W25Q64_ReadJedecId', '软件 SPI 版器件函数调用 SoftSPI 接口。'),
            task('spi_bitbang/empty.c', 'main', '读取并打印 JEDEC ID；先核对模块供电与 WP/HOLD。')],
    'c05': [task('spi_register/hard_spi.h', 'HardSPI_Init SPI_Begin SPI_TransferByte SPI_End', '先声明硬件 SPI 接口；同名传输函数比软件版多状态/接收参数。'),
            task('spi_register/hard_spi.c', 'HardSPI_Init SPI_Begin SPI_TransferByte SPI_End', '硬件 SPI1 的事务和 FIFO 驱动；与 s01 同名函数所用的底层接口不同。',
                 core=['while (DL_SPI_isTXFIFOFull(SPI_0_INST) && --limit) { }']),
            task('spi_register/w25q64.h', 'W25Q64_Id W25Q64_ReadJedecId', '按硬件总线版核对器件头文件。'),
            task('spi_register/w25q64.c', 'W25Q64_ReadJedecId', '硬件 SPI 版器件函数有状态返回，不能直接复制软件版文件。'),
            task('spi_register/empty.c', 'main', '读取同一器件 ID，与软件版结果比较。')],
    'c06': [task('spi_controller/w25q64.h', 'W25Q64_Read W25Q64_EraseSector W25Q64_PageProgram', '在器件头文件中增加受限读、擦除、页编程声明。'),
            task('spi_controller/w25q64.c', 'send_address write_enable wait_ready W25Q64_Read W25Q64_EraseSector W25Q64_PageProgram', '沿用 c05 的硬件总线驱动和读 ID，新增指定测试扇区的读/擦/写；先确认地址与供电。',
                 core=['if ((status & 1U) == 0U) return true;', 'if ((address & 0xFFFUL) != 0UL || address >= 0x800000UL) return false;']),
            task('spi_controller/empty.c', 'main', '先备份和读回，再按本课限制擦写测试扇区并核对结果。')],
    'car01': [], 'car02': [],
    'car03': [task('小车公共/car.h', 'MOTOR_STBY_PIN MOTOR_LEFT_IN1_PIN MOTOR_LEFT_IN2_PIN MOTOR_RIGHT_IN1_PIN MOTOR_RIGHT_IN2_PIN ENC_LEFT_A_PIN ENC_LEFT_B_PIN ENC_RIGHT_A_PIN ENC_RIGHT_B_PIN', '先按整车资源表给信号起名字并核对真实脚；PA12/PWMA 与 PA13/PWMB 的映射只在公共/board.h 定义一次。')],
    'car04': [task('小车公共/motor.c', 'motor_init', '先预装 STBY 和方向脚的安全低电平，再开 GPIO 输出；VM 仍断开。',
                   core=['gpio_output(MOTOR_PORT,MOTOR_STBY_PIN,MOTOR_STBY_IOMUX,false);']),
              task('公共/board.c', 'gpio_input', '给板载 S2/PB21 配输入上拉。'),
              task('小车公共/car_app.c', 'main', '只补 CAR_STAGE>=4 的初始化入口；别删后续阶段的完整骨架。',
                   core=['if(CAR_STAGE>=4)motor_init(); /* STBY在串口打印之前已拉低。 */',
                         'gpio_input(BUTTON_S2_PORT,BUTTON_S2_PIN,BUTTON_S2_IOMUX,true);'])],
    'car05': [task('公共/board.c', 'pwm_init pwm_force_gpio pwm_resume pwm_write', '先配置 TIMG0 的 20 kHz 双通道，再写 0%/100% 端点及比较值更新。',
                   core=['DL_TimerG_setCaptureCompareValue(TIMG0,1600U-(1600U*permille)/1000U,channel);',
                         'if(permille==0){pwm_force_gpio(channel,false);return;}']),
              task('小车公共/car_app.c', 'main', '只补第 5 关的 25%/50% 命令；STBY 保持低、VM 断开。',
                   core=['if(CAR_STAGE==5){pwm_write(0,250);pwm_write(1,500);}'])],
    'car06': [task('小车公共/motor.c', 'motor_standby motor_enable motor_set', '实现单轮方向与占空比、停机和使能；先确认旧输出已安全关闭。',
                   core=['if(!(MOTOR_PORT->DOUT31_0&MOTOR_STBY_PIN))delay_us(60);',
                         'if(previous_sign[wheel]!=0&&previous_sign[wheel]!=sign){']),
              task('小车公共/car_app.c', 'main', '只补第 6 关架空单轮启动与停止分支。',
                   core=['int16_t openloop=150;unsigned wheel_mask=CAR_STAGE==6?1U:3U;'])],
    'car07': [task('小车公共/motor.c', 'motor_brake motor_coast motor_set', '补短刹车、滑行和双轮独立命令，复查 STBY 的共同停机作用。',
                   core=['pwm_force_gpio(wheel,false); /* IN1=IN2=H，PWM任意→短刹车。 */',
                         'pwm_force_gpio(wheel,true); /* IN1=IN2=L且PWM=H→Stop高阻，PWM=L不是本条Stop。 */']),
              task('小车公共/car_app.c', 'main', '只补第 7 关双轮选择和 s/b/o 命令。',
                   core=["if(!running&&CAR_STAGE<=7){", "if(command=='b'){motor_brake(0);motor_brake(1);motor_enable();}"])],
    'car08': [task('小车公共/encoder.c', 'encoder_init GROUP1_IRQHandler encoder_snapshot', '先启用左轮 AB 输入与共享中断，再抓取稳定快照。',
                   core=['if(DL_Interrupt_getPendingGroup(DL_INTERRUPT_GROUP_1)!=DL_INTERRUPT_GROUP1_IIDX_GPIOB)return;',
                         'uint32_t pins=ENC_PORT->DIN31_0; /* 同一次读取同时采样AB，缩短读取间隔。 */']),
              task('小车公共/car_app.c', 'main', '本关只允许手转看左轮计数；不要给电机接 VM。',
                   core=['if(CAR_STAGE>=8)encoder_init(CAR_STAGE>=10);'])],
    'car09': [task('小车公共/encoder.c', 'state_of GROUP1_IRQHandler', '写四倍频 Gray 状态表，非法跳变单独计数。',
                   core=['static const int8_t delta[16]={0,1,-1,0, -1,0,0,1, 1,0,0,-1, 0,-1,1,0};',
                         'if((old^now)==3U)bad[wheel]++;'])],
    'car10': [task('小车公共/encoder.c', 'encoder_init GROUP1_IRQHandler encoder_snapshot', '在原有左轮实现上加入右轮 AB；两路向前符号先用手转统一。',
                   core=['if(both)ENC_PORT->POLARITY31_16=(ENC_PORT->POLARITY31_16&~(GPIO_POLARITY31_16_DIO16_MASK|GPIO_POLARITY31_16_DIO17_MASK))|'])],
    'car11': [task('小车公共/car_config.h', 'COUNTS_PER_WHEEL_REV_LEFT COUNTS_PER_WHEEL_REV_RIGHT WHEEL_DIAMETER_MM_LEFT WHEEL_DIAMETER_MM_RIGHT', '先手转输出轮十整圈并重复计数，得到实测参数；没有实测值时保持默认禁止闭环启动。',
                   measure=True)],
    'car12': [task('公共/board.c', 'tick_10ms_init', '单独初始化 TIMG6 的 10 ms 节拍。',
                   core=['DL_TimerG_ClockConfig clock={.clockSel=DL_TIMER_CLOCK_BUSCLK,.divideRatio=DL_TIMER_CLOCK_DIVIDE_1,.prescale=31};']),
              task('小车公共/car_app.c', 'TIMG6_IRQHandler main', 'ISR 只计拍；main 每 10 ms 取快照、每 100 ms 提交日志。',
                   core=['if(now==handled)continue;', 'if(now-handled>1U&&running){fault=true;running=false;motor_standby();}']),
              task('小车公共/logger.c', 'decimal log_frame log_pump', '组装数字与短帧，泵送一次只尝试提交一个字节，控制循环不等串口。',
                   core=['void log_pump(void){if(tail!=head&&uart_try_put(queue[tail]))tail=(tail+1U)&255U;}'])],
    'car13': [task('小车公共/controller.c', 'clip pi_update', '先写单轮 P 输出、限幅和变化率；本课不累计积分。',
                   core=['if(output>s->previous+PWM_SLEW)output=s->previous+PWM_SLEW;']),
              task('小车公共/car_app.c', 'main', '只补左轮闭环目标换算与调用；右轮保持滑行。',
                   core=['float target[2]={step_mm*cpr[0]/circumference[0],step_mm*cpr[1]/circumference[1]};'])],
    'car14': [task('小车公共/controller.c', 'pi_update', '在 P 版上加入双轮积分与抗饱和，核对周期是 10 ms。',
                   core=['if(!((raw>PWM_LIMIT&&error>0)||(raw<0&&error<0)))s->integral=proposed;']),
              task('小车公共/car_app.c', 'main', '把闭环调用扩到左右两轮。',
                   core=['output[i]=pi_update(&pi[i],target[i],(float)delta[i],CAR_STAGE>=14);'])],
    'car15': [task('小车公共/car_app.c', 'main', '在速度内环前加入毫米累计距离差与限幅修正；不是航向传感器。',
                   core=['float correction=(distance[0]-distance[1])*STRAIGHT_GAIN;'])],
    'car16': [task('小车公共/car_app.c', 'main', '补控制失约、命令超时、非法编码器变化、无反馈和故障清除分支。',
                   core=['sample.invalid[0]+sample.invalid[1]-invalid_baseline>10U||edges>MAX_TOTAL_EDGE_RATE/100U',
                         'if(no_edge_ticks[i]>=50U){running=false;fault=true;motor_standby();output[0]=output[1]=0;}'])],
}


# ── 照抄生成（不考）────────────────────────────────────────────────────────
# 这些块在 SysConfig 工程里由工具生成；本课要理解"为什么是这个顺序/这个值"，
# 但逐字符的语句本身不属于练习内容。
COPY_EQUIV = {
    ('公共/board.c', 'board_init'): ('GPIO 复位/供电 + SYSCTL 时钟恢复', 'SYSCFG_DL_initPower() + SYSCFG_DL_SYSCTL_init()',
        '这一段里的复位/供电/时钟恢复语句在 SysConfig 工程里由工具生成。要记住的只有两件事：先 RSTCTL 再 PWREN，以及先加大 Flash 等待再降频；末尾 3 行 SysTick 才是自己写的。'),
    ('公共/board.c', 'gpio_output'): ('先高阻、装初值、接 PINCM、开输出', 'DL_GPIO_initDigitalOutput(PINCM)',
        '语句照抄，考点是这四步的先后顺序：不按这个顺序，配置过程中引脚会出现非预期脉冲。'),
    ('公共/board.c', 'gpio_input'): ('输入 + 内部上拉 + PINCM', 'DL_GPIO_initDigitalInputFeatures(PINCM)',
        'INENA 和 PIPU 由配置项决定，宏名照抄；要知道"上拉只在断线时给弱默认值"。'),
    ('公共/board.c', 'uart_init'): ('UART0 寄存器初始化', 'SYSCFG_DL_UART_0_init()',
        '12 个寄存器名照抄。必须自己算的只有 IBRD/FBRD：32MHz/(16×9600)=208+21/64。'),
    ('公共/board.c', 'pwm_init'): ('TIMG0 双通道 PWM 配置', 'SYSCFG_DL_TIMG0_init()',
        'DL_TimerG 的配置结构体和调用序列与 SysConfig 生成的一致，照抄。要能自己推出 32MHz/1600=20kHz。'),
    ('公共/board.c', 'tick_10ms_init'): ('TIMG6 周期定时器配置', '定时器模块的 SysConfig 生成块',
        '结构体照抄。要能自己算 prescale=31 与 period=9999 得出 10ms。'),
    ('uart_register/uart0_basic.c', 'UART0_BasicInit'): ('UART0 寄存器直写版初始化', 'SYSCFG_DL_UART_0_init()',
        '本课故意展开成寄存器版，语句照抄即可；练习点在波特率分频和"先关 CTL0 再改 LCRH"。'),
    ('i2c_bitbang/soft_i2c.c', 'SoftI2C_Init'): ('两条线配成无上拉的普通输入', 'GPIO 模块的 SysConfig 生成块',
        'PINCM15/PINCM16 是查引脚表得来的，不靠记忆。'),
    ('i2c_one_board/soft_i2c.c', 'SoftI2C_Init'): ('两条线配成无上拉的普通输入', 'GPIO 模块的 SysConfig 生成块',
        '沿用 i01；PINCM15/PINCM16 查表。'),
    ('spi_bitbang/soft_spi.c', 'SoftSPI_Init'): ('CS/MISO/MOSI/SCLK 配成 GPIO', 'GPIO 模块的 SysConfig 生成块',
        'PINCM23–PINCM26 是查引脚表得来的，不靠记忆。'),
    ('i2c_controller/hard_i2c.c', 'HardI2C_Init'): ('SysTick 装载与计数使能', 'board_init() 已经做过；SysConfig 工程里属公共底座',
        '这 3 行是重复样板，照抄。i2c_controller 用 SYSCFG_DL_init() 而不是 board_init()，所以这里补一次。'),
    ('i2c_repeat_start/hard_i2c.c', 'HardI2C_Init'): ('SysTick 装载 + NVIC 清 pending / 使能', 'board_init() + 中断模块生成块',
        '照抄。考点是"外设 IMASK 和 CPU 侧 NVIC 是两步"。'),
    ('spi_register/hard_spi.c', 'HardSPI_Init'): ('SYSCFG_DL_init() + CS 引脚改回 GPIO 控制', 'SYSCFG_DL_init() + GPIO 生成块',
        '照抄。考点是"一次 Flash 命令含多字节，CS 必须手动跨字节保持"。'),
    ('spi_controller/hard_spi.c', 'HardSPI_Init'): ('SYSCFG_DL_init() + CS 引脚改回 GPIO 控制', 'SYSCFG_DL_init() + GPIO 生成块',
        '与 c05 同一份，照抄。'),
    ('小车公共/encoder.c', 'encoder_init'): ('PINCM/上拉 + 双边沿 + ICLR/IMASK/NVIC', 'GPIO 中断模块的 SysConfig 生成块',
        '语句照抄。练习点是"先读 DIN 存初态，再开中断"，否则上电第一拍会乱计数。'),
}


# ── TI 例程派生工程的锚点 ──────────────────────────────────────────────────
# 这些工程的 C 文件就是 TI 官方例程原文（只多了几行中文提示）。许可证、include、
# SYSCFG_DL_init()、外设参数初始化、等待循环一律照抄；只把下面这几句真正写一遍。
TI_CORE = {
    'f07': [('delay_cycles(DELAY);', '延时用 CPU 周期算，不是毫秒'),
            ('GPIO_LEDS_LED_BLUE_PIN | GPIO_LEDS_LED_RGB_RED_PIN |', '四个灯一次翻转，掩码只影响这几位')],
    'g01': [('NVIC_EnableIRQ(GPIO_SWITCHES_INT_IRQN);', 'CPU 侧开关；外设 IMASK 另行由生成代码打开'),
            ('GPIO_SWITCHES_PORT, GPIO_SWITCHES_USER_SWITCH_1_PIN)) {', '组1中断里先读引脚再决定亮灭')],
    'g02': [('DL_TimerG_startCounter(TIMER_0_INST);', '配置完成后才启动计数'),
            ('GPIO_LEDS_USER_LED_1_PIN | GPIO_LEDS_USER_TEST_PIN);', 'ISR 只翻转掩码指定的位')],
    'g03': [('GPIO_LEDS_PORT, GPIO_LEDS_USER_LED_1_PIN | GPIO_LEDS_USER_TEST_PIN);', 'SysTick 回调里只做一次翻转')],
    'g04': [('DL_TimerG_startCounter(PWM_0_INST);', '先核对生成的初始参数；本课再用 C 修改 CC0 比较值并测量')],
    'g05': [('pwmPeriod = gLoadValue - gCaptureCnt;', '向下计数：周期要用 LOAD 减捕获值'),
            ('CAPTURE_0_INST, DL_TIMER_CC_1_INDEX);', '读哪个通道由捕获通道决定'),
            ('DL_TimerG_setTimerCount(CAPTURE_0_INST, gLoadValue);', 'TIMER_ERR_01 勘误的手工重装')],
    'g06': [('if (DL_TimerG_getQEIDirection(QEI_0_INST) == DL_TIMER_QEI_DIR_DOWN)', '方向由硬件判断，不靠软件猜')],
    'a01': [('DL_ADC12_startConversion(ADC12_0_INST);', '软件触发一次转换'),
            ('gAdcResult = DL_ADC12_getMemResult(ADC12_0_INST, DL_ADC12_MEM_IDX_0);', '从结果存储寄存器取样'),
            ('if (gAdcResult > 0x7ff) {', '12 位半量程分界是 0x7FF')],
    'a02': [('while (DL_VREF_CTL1_READY_NOTRDY == DL_VREF_getStatus(VREF))', 'VREF 未就绪前不能启动转换'),
            ('adcResult = DL_ADC12_getMemResult(ADC12_0_INST, DL_ADC12_MEM_IDX_0);', '参考电压变了，同样的码代表不同的电压')],
    'a03': [('gADCResult[0] = DL_ADC12_getMemResult(ADC12_0_INST, DL_ADC12_MEM_IDX_0);', '四个存储位一次搬走'),
            ('case DL_ADC12_IIDX_MEM3_RESULT_LOADED:', '等到最后一位才认为整组完成')],
    'a04': [('DAC_value = (DAC12_OUTPUT_VOLTAGE_mV * 4095) / DAC12_REF_VOLTAGE_mV;', '码值由目标电压和参考电压算出来'),
            ('DL_DAC12_output12(DAC0, DAC_value);', '写 12 位输出码，再使能')],
    'a05': [('(COMP_INST_DAC8_OUTPUT_VOLTAGE_mV * 255) / COMP_INST_REF_VOLTAGE_mV;', 'DAC8 是 8 位，满量程 255'),
            ('DL_COMP_setDACCode0(COMP_INST, dacValue);', '写阈值码，再使能比较器')],
    'u02': [('UART0->IBRD = 208;', '32MHz/(16×9600) 的整数部分'),
            ('if (((start - SysTick->VAL) & 0x00ffffffU) > CPU_HZ / 10U)', '有界等待，故障时不死循环')],
    'c02': [('DL_DMA_setSrcAddr(DMA, DMA_CH0_CHAN_ID, (uint32_t)(&UART_0_INST->RXDATA));', '源是 UART 数据寄存器，不递增'),
            ('DL_DMA_setTransferSize(DMA, DMA_CH0_CHAN_ID, UART_PACKET_SIZE);', '数量按数据项算，不是字节数'),
            ('case DL_UART_MAIN_IIDX_DMA_DONE_RX:', '完成事件是 RX 搬完，不是 TX')],
    'c07': [('DL_MCAN_writeMsgRam(MCAN0_INST, DL_MCAN_MEM_TYPE_BUF, 1U, &txMsg);', '写入消息 RAM 之后才敢发请求'),
            ('if ((txMsg.data[0] != rxMsg.data[0]) ||', '回环验收：逐字节比对才算通过'),
            ('if (DL_MCAN_MSG_INT != intrStatus) {', '中断状态必须正好等于 RX+TX 组合')],
    'c08': [('txMsg.dlc = 1U;', 'DLC 是数据长度码，不是字节缓冲区大小'),
            ('while (DL_MCAN_OPERATION_MODE_NORMAL != DL_MCAN_getOpMode(MCAN0_INST))', '总线未进入 Normal 模式前不能发'),
            ('DL_MCAN_TXBufAddReq(MCAN0_INST, 0U);', '加发送请求，不是直接发字节')],
    'd01': [('DL_DMA_setTransferSize(', '数量 = sizeof/元素宽度，不能直接填字节数'),
            ('gVerifyResult &= gSrcData[i] == gDstData[i];', '逐字比对，任一处不等就为假')],
    'd02': [('DL_TimerG_startCounter(TIMER_0_INST);', 'PLL 在 .syscfg，C 侧只验证节拍变化')],
    'd03': [('DL_SYSCTL_setPowerPolicySTOP0();', '切到 STOP0：注意哪些时钟会被关掉'),
            ('DL_SYSCTL_setPowerPolicyRUN0SLEEP0();', '再切回 RUN0/SLEEP0 做对照'),
            ('if (count == 1) {', '数节拍决定何时切换，不是固定延时')],
    'd04': [('WWDT0_INST->WWDTCNTRST = 0x000000A7U; /* 32位写一次，只重启WWDT计数，不是复位MCU。 */',
             '这一条 32 位魔数写就是"喂狗"；写在窗口开之前会被当成过早喂狗')],
    'd05': [('gCmdStatus = DL_FlashCTL_eraseMemoryFromRAM(', '擦除也在 RAM 里执行命令，不能边跑边擦自己'),
            ('gCmdStatus = DL_FlashCTL_programMemoryFromRAM8WithECCGenerated(', 'ECC 由硬件生成；目标地址必须按 8 字节对齐'),
            ('gCmdStatus = DL_FlashCTL_programMemoryFromRAM64WithECCGenerated(', '64 位一次编程也要分两次 32 位装入')],
}


# ── 本课不新增手敲代码的 TI 派生工程 ──────────────────────────────────────
TI_NO_CODE = {
    'a06': 'OPA 跟随器全部在 .syscfg 里配好：main 只有 SYSCFG_DL_init() 和 __WFI()，没有任何一行是你自己该写的逻辑。本课验收靠示波器和引脚配置，不靠打字量。',
    'w01': 'w01 与 d04 的 C 源码、.syscfg 当前是同一份快照，重敲一遍没有意义。要看到"过早喂狗被复位"，必须自己在 SysConfig 里把 WWDT 窗口开区间和喂狗周期改成不一致，再重新生成。',
    'w02': 'w02 同样与 d04 共用一份快照。要看到"来不及喂狗被复位"，必须自己在 SysConfig 里把喂狗周期拉长到超过窗口，再重新生成。',
}


# ── 生成标识符的分类说明 ──────────────────────────────────────────────────
TOKEN_KIND = [
    (re.compile(r'_INST_IRQHandler$|_INST_INT_IRQN$|_INT_IIDX$'), 'irq', '中断入口名/中断号：在 .syscfg 里改实例名就会跟着改。'),
    (re.compile(r'_INST$'), 'instance', '外设实例别名：指向 TIMG0/I2C1/SPI1 这类真实外设寄存器块。'),
    (re.compile(r'_CHAN_ID$'), 'chan', 'DMA 通道号：由 .syscfg 的通道分配决定。'),
    (re.compile(r'_PIN$|_IOMUX$'), 'pin', '引脚与 PINCM 掩码：由 .syscfg 里给信号起的名字生成。'),
    (re.compile(r'_PORT$'), 'port', '端口基地址：GPIOA/GPIOB。'),
    (re.compile(r'_LOAD_VALUE$|_NUM$|_INTERRUPTS$|_FREQ$'), 'value', '由 .syscfg 计算或汇总出的常数。'),
]


def token_kind(name):
    for pattern, kind, note in TOKEN_KIND:
        if pattern.search(name):
            return kind, note
    return 'value', '由 .syscfg 生成或汇总出的常数。'


# ── 自动推导 ──────────────────────────────────────────────────────────────
FUNCTION = re.compile(r'(?m)^\s*(?:static\s+)?(?:inline\s+)?(?:const\s+)?(?:void|bool|int|unsigned|uint\w+_t|int\w+_t|float|double|EncoderSnapshot|PIState|DL_\w+|GPIO_Regs\s*\*|[A-Za-z_]\w*\s*\*)\s*\**\s*(\w+)\s*\([^;{}]*?\)\s*\{')
LICENSE = re.compile(r'\A\s*/\*.*?Copyright \(c\).*?\*/\s*', re.S)
INCLUDE = re.compile(r'(?m)^[ \t]*#include[ \t]+["<][^">]+[">][ \t]*$')


def functions(code):
    return list(dict.fromkeys(FUNCTION.findall(code)))


def line_of(code, snippet):
    """把源码片段解析成 1 基行号；要求唯一出现。"""
    count = code.count(snippet)
    if count != 1:
        raise ValueError('锚点片段在文件中出现 %d 次（必须唯一）：%r' % (count, snippet[:70]))
    return code[:code.index(snippet)].count('\n') + 1


def resolve_target(code, symbol):
    """把一个符号解析成它在文件里的真实行范围，供网页点一下直接跳过去。

    顺序很重要：先认宏，再认函数定义，再认 typedef，最后退化成"第一处出现"的
    声明行。解析不出来的直接报错——宁可在构建时炸，也不要在网页上给一个点了没
    反应的链接。
    """
    lines = code.split('\n')
    macro = re.search(r'(?m)^[ \t]*#define[ \t]+' + re.escape(symbol) + r'\b', code)
    if macro:
        start = code[:macro.start()].count('\n') + 1
        end = start
        while end < len(lines) and lines[end - 1].rstrip().endswith('\\'):
            end += 1
        return start, end, 'define'
    fn = re.search(r'(?m)^[^\n]*\b' + re.escape(symbol) + r'\s*\([^;{}]*\)\s*\{', code)
    if fn:
        start = code[:fn.start()].count('\n') + 1
        depth, i = 0, code.find('{', fn.start())
        while i < len(code):
            if code[i] == '{':
                depth += 1
            elif code[i] == '}':
                depth -= 1
                if not depth:
                    break
            i += 1
        return start, code[:i].count('\n') + 1, 'function'
    typedef = re.search(r'typedef\s+struct\s*\{[^}]*\}\s*' + re.escape(symbol) + r'\s*;', code, re.S)
    if typedef:
        return (code[:typedef.start()].count('\n') + 1,
                code[:typedef.end()].count('\n') + 1, 'typedef')
    decl = re.search(r'(?m)^[^\n]*\b' + re.escape(symbol) + r'\b', code)
    if decl:
        line = code[:decl.start()].count('\n') + 1
        return line, line, 'decl'
    raise ValueError('无法定位符号 %r 的定义行' % symbol)


def annotate(code, anchors):
    """把锚点扩成 ±WINDOW 行的逐行注释块，跳过纯结构行。"""
    lines = code.split('\n')
    wanted = set()
    for a in anchors:
        lo = max(1, a['line'] - WINDOW)
        hi = min(len(lines), a['line'] + WINDOW)
        for n in range(lo, hi + 1):
            if not STRUCTURAL.match(lines[n - 1]):
                wanted.add(n)
    marks = {a['line'] for a in anchors}
    return [dict(line=n, code=lines[n - 1].rstrip(), anchor=n in marks) for n in sorted(wanted)]


def indent_quote(code, line, limit=96):
    """取该行的真实源码文本，去掉首尾空白并限长，用于清单显示。"""
    text = code.split('\n')[line - 1].strip()
    return text if len(text) <= limit else text[:limit - 3].rstrip() + '...'


def plan_markdown(plan):
    """三栏清单的纯文本版本，供跟做说明与保姆级手册共用。"""
    out = []
    if plan['new']:
        for item in plan['new']:
            if item['scope'] == 'measure':
                out.append('- **本课填写实测值** `' + item['file'] + '`：' + '、'.join('`' + s + '`' for s in item['symbols']) + '。' + item['instruction'])
                continue
            out.append('- **本课新敲** `' + item['file'] + '`：' + '、'.join('`' + s + '`' for s in item['symbols']) + '。' + item['instruction'])
            if item['anchors']:
                out.append('  - 行锚点（只重写这几行，其余照抄）：')
                for a in item['anchors']:
                    out.append('    - 第 ' + str(a['line']) + ' 行：`' + a['code'] + '`' + (('——' + a['label']) if a['label'] else ''))
    else:
        out.append('- **本课无新增手敲代码**：使用完整工程，按本关要求核对配置或测量。')
    if plan['copy']:
        out.append('- **照抄生成（不考默写）**：')
        for item in plan['copy']:
            out.append('  - `' + item['file'] + '` 第 ' + item['lines'] + ' 行 · ' + item['label'] + '（' + str(item['count']) + ' 行）→ 等价于 ' + item['equivalent'] + '。' + item['note'])
    if plan['tokens']:
        out.append('- **生成标识符读表（认得即可，不背）**：' + '、'.join('`' + t['name'] + '`' for t in plan['tokens']) + '。名字全部来自 ti_msp_dl_config.h；改 .syscfg 就会跟着改，不要在 C 文件里另起同义宏。')
    if plan['read']:
        out.append('- **只读懂（不需要打）**：')
        for item in plan['read']:
            out.append('  - `' + item['file'] + '` 第 ' + item['lines'] + ' 行 · ' + item['label'] + '：' + item['note'])
    if plan['pinmap']:
        out.append('- **引脚宏是查表结果，不是记忆题**：' + plan['pinmap']['note'])
        out.append('')
        out.append('| 宏名 | 引脚 | PINCM | 板载接点 |')
        out.append('|---|---|---|---|')
        for r in plan['pinmap']['rows']:
            out.append('| `' + r[0] + '` | ' + r[1] + ' | ' + r[2] + ' | ' + r[3] + ' |')
    if plan['license']:
        out.append('- **许可证头**：`' + plan['license']['file'] + '` 第 ' + plan['license']['lines'] + ' 行整段复制，不手打。')
    if plan['linked']:
        out.append('- **构建自动链接**：' + '；'.join('`' + x['file'] + '`' + (('（' + '、'.join(x['symbols']) + '）') if x['symbols'] else '') for x in plan['linked']) + '。' + plan['linked'][0]['reason'])
    return '\n'.join(out)


def generated_tokens(project, files, used_code):
    """读取 SysConfig 生成头文件，找出本课手敲文件里实际用到的生成宏。"""
    header = files.get(project + '/ti_msp_dl_config.h')
    if not header:
        return []
    names = re.findall(r'(?m)^#define\s+([A-Z][A-Za-z0-9_]+)\b', header['code'])
    skip = {'TI_', 'SYSCONFIG_WEAK', 'POWER_STARTUP_DELAY', 'CPUCLK_FREQ', 'CONFIG_'}
    out = []
    for name in sorted(set(names)):
        if any(name.startswith(x) or name == x for x in skip):
            continue
        hits = len(re.findall(r'\b' + re.escape(name) + r'\b', used_code))
        if not hits:
            continue
        kind, note = token_kind(name)
        out.append(dict(name=name, kind=kind, hits=hits, note=note))
    return out


def derive_common(project, path, code, plan):
    """许可证头、include、生成入口——这些对任何 C/H 文件都成立。"""
    license_block = LICENSE.match(code)
    if license_block:
        lines = license_block.group(0).rstrip('\n').count('\n') + 1
        plan['copy'].append(dict(file=path, label='TI / 官方许可证声明',
            equivalent='原文照录', lines='1-%d' % lines, count=lines,
            note='整段复制粘贴，一个字符都不要手打。删掉它会违反 TI 的再分发条件。', kind='license'))
        plan['license'] = dict(file=path, lines='1-%d' % lines, count=lines)
    groups = []
    for match in INCLUDE.finditer(code):
        line = code[:match.start()].count('\n') + 1
        if groups and line == groups[-1][-1][0] + 1:
            groups[-1].append((line, match.group(0)))
        else:
            groups.append([(line, match.group(0))])
    for group in groups:
        first, last = group[0][0], group[-1][0]
        names = '、'.join(re.search(r'[<"]([^">]+)[">]', text).group(1) for _, text in group)
        plan['copy'].append(dict(file=path, label='包含文件',
            equivalent='工程固定写法', lines=str(first) if first == last else f'{first}-{last}',
            count=len(group), note='按当前条件编译结构照录 ' + names + '，同时保留相邻的 #if/#else/#endif。',
            kind='include'))
    if 'SYSCFG_DL_init();' in code:
        line = line_of(code, 'SYSCFG_DL_init();')
        plan['copy'].append(dict(file=path, label='SYSCFG_DL_init() 一次调用',
            equivalent='SysConfig 生成的初始化总入口', lines=str(line), count=1,
            note='照抄这一行即可；它的函数名和里面做了什么都由 .syscfg 决定，不要自己改。', kind='init'))


def derive_read(project, path, code, plan):
    """每个阅读入口绑定实际语句所在行，重复调用分别定位。"""
    patterns = [
        (r'\b(?:DL_\w+_getPendingInterrupt|DL_Interrupt_getPendingGroup)\s*\(',
         '中断来源判断', 'iskel', '先读取并判断本次中断来源，再进入对应处理分支。沿下一行查看 case 或 if 的条件与返回路径。'),
        (r'\b__(?:WFI|WFE)\s*\(', '等待 / 唤醒语句', 'wait',
         '在这里等待中断或事件。醒来后沿循环重新核对共享标志，再决定下一步操作。'),
        (r'\b__BKPT\s*\(', '有意设置的断点', 'wait',
         '程序在这里请求调试暂停，用于观察当前变量。继续执行的方式按本课调试步骤操作。'),
    ]
    for line, text in enumerate(code.splitlines(), 1):
        if text.lstrip().startswith(('/*', '*', '//')):
            continue
        for pattern, label, kind, note in patterns:
            if re.search(pattern, text):
                plan['read'].append(dict(file=path, label=label, lines=str(line), count=1,
                                         note=note, kind=kind, code=text.strip()))


def attach_plans(courses, projects):
    seen_notes = set()
    for c in courses:
        project = c.get('practice')
        if not project:
            continue
        files = {f['name']: f for f in projects[project]['files']}
        no_code = TI_NO_CODE.get(c['id'])
        if no_code:
            new = []
        elif c['id'] in TASKS:
            new = TASKS[c['id']]
        else:
            meta = json.loads((PROJECTS / project / 'project.json').read_text(encoding='utf8'))
            new = []
            for source in meta['sources']:
                name = (PROJECTS / project / source).resolve().relative_to(PROJECTS.resolve()).as_posix()
                if name in files and files[name]['role'] == 'handwrite':
                    defs = functions(files[name]['code'])
                    if defs:
                        new.append(task(name, ' '.join(defs), '按函数顺序手敲应用主体；保留原始版权声明。外设初始化以 .syscfg 和真实生成结果为准。'))
        for item in new:
            if item['file'] not in files:
                raise ValueError(f"{c['id']}: 缺少 {item['file']}")
            code = files[item['file']]['code']
            for symbol in item['symbols']:
                if not re.search(r'\b' + re.escape(symbol) + r'\b', code):
                    raise ValueError(f"{c['id']}: {item['file']} 中找不到 {symbol}")
            for snippet in item['core']:
                line_of(code, snippet)  # 只校验，越早报错越好

        plan = dict(new=[], copy=[], read=[], tokens=[], license=None, pinmap=None)
        ti_core = TI_CORE.get(c['id'], [])
        for item in new:
            code = files[item['file']]['code']
            snippets = list(item['core'])
            if not snippets and ti_core and len(new) == 1:
                snippets = [snip for snip, _ in ti_core]
            anchors = []
            for snippet in snippets:
                line = line_of(code, snippet)
                label = next((lab for snip, lab in ti_core if snip == snippet), '')
                anchors.append(dict(line=line, code=indent_quote(code, line), label=label))
            anchors.sort(key=lambda a: a['line'])
            scope = 'measure' if item.get('measure') else ('core' if anchors else 'whole')
            targets = []
            for symbol in item['symbols']:
                start, end, kind = resolve_target(code, symbol)
                targets.append(dict(symbol=symbol, line=start, end=end, kind=kind))
            rows = annotate(code, anchors) if anchors else []
            for row in rows:
                note = LINE_NOTES.get((item['file'], row['line']))
                if not note:
                    raise ValueError('%s：%s 第 %d 行没有逐行注释。凡是要渲染的源码行都必须在 '
                                     'scripts/handwrite_notes.py 里写全。行内容：%s'
                                     % (c['id'], item['file'], row['line'], row['code'].strip()[:60]))
                row['note'] = note
                seen_notes.add((item['file'], row['line']))
            instruction = item['instruction']
            if scope == 'core':
                instruction = '在完整底稿中只重写下列锚点行；函数按钮用于阅读上下文，其余语句沿用。练习目标：' + instruction.replace('按函数顺序手敲应用主体', '读懂初始化、事件和输出的顺序').replace('手敲', '理解')
            plan['new'].append(dict(file=item['file'], symbols=item['symbols'],
                                    instruction=instruction, scope=scope,
                                    anchors=anchors, targets=targets, annotated=rows))

            derive_common(project, item['file'], code, plan)
            derive_read(project, item['file'], code, plan)
            for symbol in item['symbols']:
                got = COPY_EQUIV.get((item['file'], symbol))
                if not got:
                    continue
                label, equivalent, note = got
                m = re.search(r'(?m)^[^\n]*\b' + re.escape(symbol) + r'\s*\([^;{}]*\)\s*\{', code)
                if not m:
                    continue
                start = code[:m.start()].count('\n') + 1
                depth, i = 0, code.find('{', m.start())
                while i < len(code):
                    if code[i] == '{':
                        depth += 1
                    elif code[i] == '}':
                        depth -= 1
                        if not depth:
                            break
                    i += 1
                end = code[:i].count('\n') + 1
                plan['copy'].append(dict(file=item['file'], label=label, equivalent=equivalent,
                    lines='%d-%d' % (start, end), count=end - start + 1, note=note, kind='init'))

        # 同一行只能有一种动作：从模板照抄区间中剔除本课重写锚点。
        copies = []
        for item in plan['copy']:
            excluded = {a['line'] for n in plan['new'] if n['file'] == item['file'] for a in n['anchors']}
            bounds = [int(n) for n in item['lines'].split('-')]
            first, last = bounds[0], bounds[-1]
            kept = [n for n in range(first, last + 1) if n not in excluded]
            if len(kept) == last - first + 1:
                copies.append(item)
                continue
            groups = []
            for n in kept:
                if groups and groups[-1][-1] == n - 1: groups[-1].append(n)
                else: groups.append([n])
            for group in groups:
                part = dict(item, lines=str(group[0]) if len(group) == 1 else '%d-%d' % (group[0], group[-1]), count=len(group))
                part['note'] = '此区间按完整底稿照录；本课需要重写的锚点行已从此范围剔除，另见“本课新敲”。'
                copies.append(part)
        plan['copy'] = copies

        # 生成标识符读表
        used = '\n'.join(files[i['file']]['code'] for i in plan['new'])
        plan['tokens'] = generated_tokens(project, files, used) if used else []

        # car03：引脚宏是查表抄写，不是记忆题
        if c['id'] == 'car03':
            plan['pinmap'] = dict(file='小车公共/car.h', note='下面这张表是查表结果，不是背诵内容。改引脚只改这张表，别在 driver 里另起一套名字。', rows=[
                ['MOTOR_STBY_PIN', 'PB12', 'PINCM29', 'J2.19'],
                ['MOTOR_LEFT_IN1_PIN', 'PB6', 'PINCM23', 'J2.13'],
                ['MOTOR_LEFT_IN2_PIN', 'PB7', 'PINCM24', 'J2.14'],
                ['MOTOR_RIGHT_IN1_PIN', 'PB8', 'PINCM25', 'J2.15'],
                ['MOTOR_RIGHT_IN2_PIN', 'PB9', 'PINCM26', 'J1.7'],
                ['ENC_LEFT_A_PIN', 'PB14', 'PINCM31', 'J12.3'],
                ['ENC_LEFT_B_PIN', 'PB15', 'PINCM32', 'J2.17'],
                ['ENC_RIGHT_A_PIN', 'PB16', 'PINCM33', 'J2.11'],
                ['ENC_RIGHT_B_PIN', 'PB17', 'PINCM43', 'J2.18'],
                ['BUTTON_S2_PIN', 'PB21', 'PINCM49', '板载S2'],
                ['BOARD_UART_TX_PIN', 'PA10', 'PINCM21', 'J4.34'],
                ['BOARD_UART_RX_PIN', 'PA11', 'PINCM22', 'J4.33'],
                ['BOARD_PWMA_PIN', 'PA12', 'PINCM34', 'J4.32'],
                ['BOARD_PWMB_PIN', 'PA13', 'PINCM35', 'J4.31'],
            ])

        selected = {item['file']: set(item['symbols']) for item in new}
        supplied = []
        for f in projects[project]['files']:
            if f['role'] in ('generated', 'syscfg'):
                continue
            if not (f['name'].startswith(project + '/') or f['name'] in selected or f['name'].startswith('小车公共/')):
                continue
            if f['name'] in selected:
                rest = [name for name in functions(f['code']) if name not in selected[f['name']]]
                if rest:
                    supplied.append(dict(file=f['name'], symbols=rest, reason='本课尚未重写的函数保留在完整底稿中'))
            elif f['role'] in ('handwrite', 'shared_handwrite'):
                defs = functions(f['code'])
                supplied.append(dict(file=f['name'], symbols=defs, reason='本课直接沿用完整底稿'))
        special = {
            'f08': '公共/board.c 的 uart_init/uart_get/uart_put 与 u02 的 UART0_BasicInit/Send 是两套接口；先读实现再接应用。',
            'i02': 'i01 的软 I²C 起止/ACK 原样保留；本关新增读寄存器和 MPU6050 业务函数。',
            'c04': 'c03 的 hard_i2c.c 是轮询版；本关重新学习中断/FIFO 版，不能按文件名直接覆盖。',
            'c05': '软件 SPI 与硬件 SPI 的 W25Q64 函数依赖不同；同名源码不能直接互换。',
            'c06': '硬件 hard_spi.c 与 c05 相同，沿用即可；只新增安全受限的 Flash 操作。',
            'car11': '本课唯一要动的是 4 个实测常数，不是代码。没有实测值就保持 0，闭环启动会被 calibration_ready() 挡住。',
            'a06': '本课 C 文件里没有可手敲的逻辑；验收看的是 .syscfg 里的 OPA 模式与示波器波形。',
            'w01': '沿用健康版的 C 逻辑、WWDT 时钟和25%闭窗；只把喂狗定时器 TIMER1.timerPeriod 配成 50 ms，重新生成后核对 LOAD=49（约50.35ms）。不改变WWDT窗口。',
            'w02': '沿用健康版的 C 逻辑、WWDT 时钟和25%闭窗；只把喂狗定时器 TIMER1.timerPeriod 配成 700 ms，重新生成后核对 LOAD=694（约699.9ms）。',
        }.get(c['id'], '')
        if no_code:
            special = no_code + (' ' + special if special else '')
        if c['id'].startswith('car'):
            special += ' car01～16 的 empty.c 只设置 CAR_STAGE 并包含同一份小车公共/car_app.c；必须在完整底稿中修改指定段落，不能用只写一段的草稿覆盖整个文件。'
        linked = []
        if plan['new'] and not any(i['file'].startswith('公共/') for i in plan['new']):
            application = '\n'.join(f['code'] for f in files.values() if f['name'].endswith('.c') and not f['name'].startswith('公共/'))
            referenced = [name for name in functions(files['公共/board.c']['code'])
                          if name not in ('__libc_init_array', 'memset', 'memcpy') and re.search(r'\b'+re.escape(name)+r'\s*\(', application)]
            linked.append(dict(file='公共/board.c', symbols=['__libc_init_array', 'memset', 'memcpy'] + referenced,
                reason='构建链接公共启动辅助 __libc_init_array、memset、memcpy。' +
                ('工程源码还引用：'+'、'.join(referenced)+'；实际执行受本课阶段和分支控制。' if referenced else '外设初始化由本工程自己的配置/驱动完成。') + '未列为本课新敲的公共实现沿用完整底稿。'))
        has_syscfg = any(f['role']=='syscfg' and f['name'].startswith(project+'/') for f in files.values())
        c['handwritePlan'] = dict(new=plan['new'], copy=plan['copy'], read=plan['read'],
            tokens=plan['tokens'], license=plan['license'], pinmap=plan['pinmap'],
            supplied=supplied, linked=linked,
            syscfg=[f['name'] for f in projects[project]['files'] if f['role']=='syscfg' and f['name'].startswith(project+'/')],
            generated=[f['name'] for f in projects[project]['files'] if f['role']=='generated' and f['name'].startswith(project+'/')],
            special=special,
            workflow=('先取完整工程；在 .syscfg 图形界面核对本课配置，修改后保存并重新生成；' if has_syscfg else '先取完整工程；本工程没有 .syscfg，按清单在现有 C/H 中核对寄存器、宏和驱动；') + '再按三栏清单练习——只把「本课新敲」指定的范围重新写一遍，'
                     '「照抄生成」整段复制，「只读懂」认得即可。编译、加载新 ELF、Resume，按本课现象验收。'
                     + ('本站编译脚本编译已保存的生成快照，不会自动运行 SysConfig。' if has_syscfg else '编译入口直接构建当前 C/H 与既有公共底座。'))
    extra = sorted(set(LINE_NOTES) - seen_notes)
    if extra:
        raise ValueError('这些逐行注释在源码里找不到对应行（源文件增删行导致行号错位？）：%s'
                         % ['%s 第 %d 行' % k for k in extra[:8]])
