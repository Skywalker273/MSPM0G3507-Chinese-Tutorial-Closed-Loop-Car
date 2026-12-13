"""Lesson-specific reading contracts, linked to existing C instead of invented registers."""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
SYSCTL = 'm0p/sysctl/dl_sysctl_mspm0g1x0x_g3x0x.h'

# Plain explanations come first. Register and function names are follow-up handles.
FAMILIES = {
 'gpio': (
  [('先存希望的电平', 'DOUT保存希望输出的高或低；位掩码只选中要操作的位，其他位应保持。'),
   ('再接通输出通路', 'PINCM选择这只脚做什么，DOE决定GPIO输出驱动是否打开；DOUT、用途选择和驱动开关各有分工。'),
   ('最后看实物', '引脚电压还取决于推挽或开漏、上拉和板上负载。低有效LED是输出低时亮，不能用寄存器里的1直接判断亮灭。')],
  ['DL_GPIO_initDigitalOutput', 'DL_GPIO_clearPins', 'DL_GPIO_enableOutput', 'DL_GPIO_togglePins'], ['dl_gpio.h']),
 'irq': (
  [('边沿先被硬件记住', '外部电平变化后，GPIO边沿检测产生事件；IMASK和NVIC的开关决定是否通知CPU。'),
   ('CPU稍后响应', 'CPU暂时保存原来工作的现场，按向量进入中断函数。通知不是数据搬运，引脚也没有把一个字节写进NVIC。'),
   ('处理并确认来源', '本课按真实中断组读取来源和引脚状态。返回后继续原来程序；清事件的实际方法要从本课函数实现追下去。')],
  ['DL_GPIO_enableInterrupt', 'DL_Interrupt_getPendingGroup', 'DL_GPIO_readPins', 'NVIC_EnableIRQ'], ['dl_gpio.h', 'm0p/dl_interrupt.h']),
 'timer': (
  [('先算计数有多快', '时钟源经过实际分频和预分频才到计数器。外设计数频率不直接等于CPU主频。'),
   ('计数到边界产生事件', '向下计数从LOAD到0，一轮通常包含LOAD+1拍；周期要结合本课具体模式、时钟和重装条件计算。'),
   ('事件再影响程序或输出', '计时硬件先运行，随后产生事件；是否进入ISR、翻转LED或只置软件标志，由本课源码决定。')],
  ['DL_TimerG_setClockConfig', 'DL_TimerG_initTimerMode', 'DL_TimerG_startCounter', 'DL_TimerG_getPendingInterrupt'], ['dl_timer.h', 'dl_timer.c']),
 'pwm': (
  [('一个计数周期决定频率', '定时器数一轮所需的时间就是PWM周期。修改CPU延时不会自动改变硬件PWM的频率。'),
   ('比较动作决定高低时长', '计数值遇到比较值时，输出逻辑按配置置位、清位或翻转。占空比要结合计数方向、输出动作和极性来算。'),
   ('确认更新时机再看引脚', '比较值写入后何时生效取决于更新方式。GPIO初始化、外设复用及电机驱动的STBY也必须满足，才能在实物上得到期望动作。')],
  ['DL_TimerG_initPWMMode', 'DL_TimerG_setCaptureCompareValue', 'pwm_init', 'pwm_set'], ['dl_timer.h', 'dl_timer.c']),
 'capture': (
  [('边沿时刻由硬件保存', '输入边沿到来的一刻，定时器把当时计数保存进CC寄存器；这一步无需CPU刚好赶到。'),
   ('CPU读取的是过去那一刻', 'ISR响应可能更晚，但读取的是已经保存的边沿计数。中断里手动重装发生在另一个时刻。'),
   ('按本课方向作差', '本课向下计数，先同步，再由捕获值算周期和高电平时长；同时考虑溢出、重装和TIMER_ERR_01勘误。')],
  ['DL_TimerG_getCaptureCompareValue', 'DL_TimerG_setTimerCount', 'pwmPeriod', 'pwmDuty'], ['dl_timer.h', 'dl_timer.c']),
 'uart': (
  [('CPU先提交，硬件再串行发送', 'TXDATA是写入口，字节先排队，再由内部发送电路按位输出；软件不能逐拍从TXDATA读出内部移位结果。'),
   ('用条件位决定能做什么', 'TXFF表示能否继续提交，TXFE表示排队区是否已空，BUSY还包括收发活动；排队空和整帧在线路上发完是两件事。'),
   ('接收有自己的时序', '外部起始沿进入RX，接收硬件按本课过采样配置恢复位节拍；收到完整字符后，软件或DMA才读取RXDATA。')],
  ['UART0->CTL0', 'UART0->TXDATA', 'UART0->RXDATA', 'DL_UART_Main_transmitData'], ['dl_uart.h', 'dl_uart_main.h']),
 'i2c': (
  [('先分清拉低和松手', '开漏输出只能拉低或释放，上拉电阻使释放的线路回高；程序释放SCL后仍要观察实际线电平。'),
   ('看时钟和第九拍', '数据通常在SCL低期间改变、高期间被采样；START/STOP是规定的例外。每个字节后由接收方在第九拍ACK或NACK。'),
   ('再看整笔事务', '7位地址与线上带方向位的地址字节不同。写完STOP再读与保持总线的重复起始不同；读末字节NACK可以是正常结束。')],
  ['DL_I2C_startControllerTransfer', 'DL_I2C_startControllerTransferAdvanced', 'DL_I2C_fillControllerTXFIFO', 'release', 'pull_low'], ['dl_i2c.h', 'dl_i2c.c']),
 'spi': (
  [('两条数据线同时工作', '每个时钟同时推进MOSI和MISO。读 W25Q64 的 ID 时，主控先发 0x9F；随后发送占位字节提供时钟，Flash 才能依次输出 ID。'),
   ('分清改数据的沿与采样的沿', 'CPOL决定时钟空闲电平，CPHA决定在第一个还是第二个时钟沿采样。两端必须约定一致。'),
   ('片选要保持完整事务', '片选选中 W25Q64 后，命令字节和后续返回的 ID 字节属于同一笔事务；读完才释放片选。软件 SPI 由 CPU 逐位操作 GPIO，硬件 SPI 由外设移位。')],
  ['DL_SPI_transmitData8', 'DL_SPI_receiveData', 'DL_SPI_init', 'gpio_write'], ['dl_spi.h', 'dl_spi.c']),
 'can': (
  [('先写消息，再请求发送', 'CPU把ID、长度和数据写进MCAN消息RAM，再提交发送请求；不是CPU逐位控制CANH/CANL。'),
   ('总线与对端共同参与', '外部模式需要收发器、线路和其他节点。仲裁时读到显性覆盖隐性，失去仲裁的节点停止争用并转为接收。'),
   ('应答和应用处理分开', 'ACK确认有节点正确接收合法帧；它不保证对方应用已处理命令。接收过滤、消息RAM和CPU取数据是后续不同环节。')],
  ['DL_MCAN_writeMsgRam', 'DL_MCAN_TXBufAddReq', 'DL_MCAN_readMsgRam', 'DL_MCAN_clearNewDataStatus'], ['dl_mcan.h', 'dl_mcan.c']),
 'dma': (
  [('CPU配置一份搬运任务', '源地址、目标地址、每项宽度、项数和触发条件缺一不可；项数不等于总字节数。'),
   ('DMA自己逐项读和写', '每完成一项，按配置更新内部源/目标位置和剩余数量。只有设置递增的一端才前进，32位一项占4字节。'),
   ('完成通知后仍要验证内容', 'CPU收到完成事件后检查目标数组及错误状态；完成标志不代替逐项读回比较。')],
  ['DL_DMA_setSrcAddr', 'DL_DMA_setDestAddr', 'DL_DMA_setTransferSize', 'DL_DMA_getPendingInterrupt'], ['dl_dma.h', 'dl_dma.c']),
 'adc': (
  [('先采下这一刻的电压', '采样时间用来让内部采样电容取得输入电压；输入阻抗、采样时间和参考电压都会影响结果。'),
   ('硬件逐次试探并形成数字码', '12位逐次逼近是内部电路原理示意，不是CPU循环写一个“试探寄存器”。转换完成后结果存到对应MEM位置。'),
   ('再由CPU取结果', '采样触发、完成事件和CPU读取是不同时间。本课如果配置多个MEM位置，还要核对它们是否映射同一输入。')],
  ['DL_ADC12_startConversion', 'DL_ADC12_getMemResult', 'DL_ADC12_configConversionMem', 'DL_ADC12_setSampleTime0'], ['dl_adc12.h', 'dl_adc12.c']),
 'encoder': (
  [('先比较相邻两次AB状态', '00、01、11、10依次变化，合法相邻状态只改变一位。方向来自前后变化，单看当前00不能判断方向。'),
   ('再按本课方式解码', '小车由GPIO中断和状态表解码，g06由单个QEI外设处理。四倍频是数边沿，不自动等于输出轮转了多少圈。'),
   ('把计数换成物理量', '输出轮每圈计数CPR、左右符号和轮径需要实测；计数快照与采样时间确定后才能算速度和距离。')],
  ['DL_TimerG_getQEIDirection', 'encoder_snapshot', 'encoder_delta', 'previous[', 'delta['], ['dl_timer.h']),
 'pi': (
  [('先取得同一周期的计数差', '先保存编码器计数快照，再得到本周期增量；目标与测量必须使用一致单位。CPU从测量得到误差。'),
   ('P处理当前误差，I补偿持续偏差', 'P按当前快慢差调整，I累积偏差。积分启用条件、限幅、抗饱和和指令斜率要与本课控制器一致。'),
   ('再输出并等待下一次反馈', 'CPU计算出PWM指令，定时器和驱动器作用于电机，下一周期的编码器计数再反映结果。故障、停机和默认待机条件优先于控制输出。')],
  ['pi_update', 'controller_step', 'encoder_snapshot', 'motor_set', 'fault'], ['dl_timer.h']),
 'wwdt': (
  [('看门狗按自己的配置计时', '它检查程序是否按规定节奏报平安，不能用CPU正在忙或进入等待来代替计时判断。'),
   ('先看窗口，再决定能否服务', '闭窗时过早写服务口令会违规，开窗内服务才重新开始计数；超时后旧程序已不能靠迟到写入挽回。'),
   ('区分重启计数和芯片复位', '正常服务只重启看门狗计数，违规可能使整个MCU复位。重开后应检查复位原因并重新执行初始化。')],
  ['DL_WWDT_restart', 'WWDTCNTRST', 'DL_SYSCTL_getResetCause', 'DL_WWDT_init'], ['dl_wwdt.h']),
 'power': (
  [('先选择策略和唤醒来源', 'WFE或WFI只是进入等待的入口；到底进入哪个低功耗状态、保留哪些时钟，由本课SYSCTL和外设配置决定。'),
   ('CPU与外设分别看', 'CPU不执行指令时，某些外设仍可按自己的时钟运行，另一些会停下。不能把所有计数器都画成继续走或全部冻结。'),
   ('唤醒后验证恢复', '区分事件唤醒与进入ISR，检查时钟、外设和应用状态是否按预期恢复。板载调试器和LED会影响实测电流。')],
  ['DL_SYSCTL_setPowerPolicy', '__WFE', '__WFI', 'DL_SYSCTL_setMCLKSource'], [SYSCTL]),
 'clock': (
  [('时钟先从来源走到分支', '参考源、PLL、输出分频、主时钟和外设时钟是不同节点，不能把PLL某个输出直接当所有外设频率。'),
   ('等稳定，再核对比例和切换', 'CPU按本课顺序检查稳定状态和FCC测量结果，设置分频后选择主时钟；失败需要走实际重试或错误路径。'),
   ('切换后重算时序', 'UART、定时器和软件延时取决于各自的时钟路径。测CLKOUT只能证明所选输出节点，不能代替所有分支的验证。')],
  ['DL_SYSCTL_enableSYSPLL', 'SYSPLLGOOD', 'DL_SYSCTL_setMCLKSource', 'DL_SYSCTL_enableExternalClock'], [SYSCTL]),
 'dac': (
  [('CPU先把目标电压换算成码', '依照本课整数公式得到12位数字；目标电压、参考电压和实际码值需要分别记录。'),
   ('DAC电路依参考产生模拟电压', '写数据入口后由模拟电路产生输出。初始化中的使能与主程序中的再次使能要按真实执行顺序看。'),
   ('测量而不是相信显示数字', '用正确模拟输出脚对参考地测量，核对建立时间、允许负载和参考误差；DAC输出不是电源。')],
  ['DAC_value =', 'DL_DAC12_output12', 'DL_DAC12_enable', 'DL_VREF_enable'], ['dl_dac12.h', 'dl_dac12.c']),
 'comparator': (
  [('分别接入待比较量和阈值', '比较器只比较两个模拟电压的大小；内部阈值DAC的码不是外部输入电压的ADC结果。'),
   ('迟滞使来回切换有两个门槛', '输入上升和下降的切换条件不同，小波动不必立即反转。具体门槛受配置和电气误差影响。'),
   ('输出变化后才通知程序', '比较器硬件先改变输出，事件再通知CPU进入ISR，最后按程序控制LED。比较结果与LED亮灭不是同一节点。')],
  ['DL_COMP_refVoltageInit', 'DL_COMP_setDACCode0', 'DL_COMP_enable', 'DL_COMP_IIDX_OUTPUT_EDGE'], ['dl_comp.h', 'dl_comp.c']),
 'opa': (
  [('先认清正端、负端和输出', '三者是不同的模拟节点。本课选择开放的放大器通路，电压跟随需要实际接通外部负反馈。'),
   ('输出回到负端形成反馈', '放大器比较正端输入和负端反馈，自动改变输出来减小差值。反馈来自输出，不是把输入写入另一寄存器。'),
   ('在允许范围内验证跟随', 'CPU只配置并使能，不逐次计算模拟输出；输入共模范围、输出摆幅、稳定性和负载限制仍需按手册核对。')],
  ['DL_OPA_init', 'DL_OPA_enableRailToRailInput', 'DL_OPA_enable', 'gOPA_0Config0'], ['dl_opa.h', 'dl_opa.c']),
 'flash': (
  [('先证明这块地址属于实验', '根据链接空间和扇区边界确认地址未放应用代码，再解除对应区域的保护。地址、数据和控制命令是不同东西。'),
   ('从RAM执行关键命令', 'FromRAM函数先配置Flash控制器，再跳到SRAM中的小函数写CMDEXEC并轮询STATCMD。这样关键执行与等待代码不依赖正在操作的Flash；本工程链接脚本放置.ramfunc，启动代码在main前把它从Flash复制到SRAM。'),
   ('擦除、编程和结果分别核对', '擦除影响整个扇区。MSPM0擦除态直接读出不确定，应以BLANKVERIFY判断空白；编程遵守本课宽度、对齐和ECC规则。命令返回后保护恢复，下次操作要重新解锁，失败应停止正常成功流程。'),
   ('命令完成后仍要读回', '检查命令状态，再用调试器查看实验地址的实际字节内容；本例没有自动逐项比较程序。成功LED只表示程序走到相应分支，不能代替数据读回。'),
   ],
  ['MAIN_BASE_ADDRESS', 'DL_FlashCTL_eraseMemoryFromRAM', 'DL_FlashCTL_programMemoryFromRAM', 'gErrorType'], ['dl_flashctl.h', 'dl_flashctl.c']),
 'rtos': (
  [('先创建任务和任务间通路', '任务有各自的栈和运行现场，但单核CPU一次只执行一个任务；软件队列存数据，不是UART硬件FIFO。'),
   ('阻塞会把CPU交给别人', '任务等队列或等时间时进入阻塞，调度器从就绪任务中选择可运行者。高优先级任务被唤醒后可以抢占。'),
   ('唤醒不是从main重新开始', '内核保存和恢复任务现场，使任务从等待点继续；节拍时间、超时及tickless idle都由实际配置决定。')],
  ['xTaskCreate', 'xQueueCreate', 'xQueueSend', 'xQueueReceive', 'vTaskDelayUntil'], []),
}

# Every animated course has its own focus and a check that cannot be answered by
# merely saying "the token moved". Do not silently replace an unknown lesson.
FOCUS = {
 'z01': ('先预装高电平，再选择用途和打开输出；沿gpio_write追到DOUTTGL的位掩码与临界区。', 'DOE还没打开时，为什么DOUT已经有值却不能说引脚已被驱高？'),
 'f07': ('初始化先清低并使能；main再将PB22置高，延时后首次toggle高→低，蓝灯亮；完整调用还包含PB16测试脚。', '第一次toggle前PB22为什么为高？500ms翻转间隔对应多长的完整亮灭周期？'),
 'g01': ('把PB21边沿、GPIO事件、中断组来源读取、CPU读输入与LED操作连起来。', 'CPU进入ISR的时刻，和按键边沿的时刻为什么不是同一件事？'),
 'g02': ('追踪本课TimerG的真实源、分频、LOAD、周期事件和LED翻转；一次翻转不等于一次完整亮灭周期。', '每500ms翻转一次，完整亮灭一轮是多少时间？怎样从配置算出？'),
 'g03': ('SysTick属于内核计时资源，按LOAD、VAL、CTRL及中断增加软件节拍；与TimerG分开。', '清当前计数和修改重装值分别改变什么？为什么不能把SysTick当TimerG？'),
 'g04': ('按本课向下计数、两个比较通道和IMMEDIATE更新方式理解频率及不同占空比。', '把比较值调大时高电平变长还是变短？请结合输出动作解释。'),
 'g05': ('按CC1上升沿、CC0下降沿及ISR手动重装，计算本课周期和占空比。', 'ISR响应变晚会改变已经捕获的值吗？手动重装又会引入哪种影响？'),
 'g06': ('只用本课单个硬件QEI解释AB方向；普通边沿由硬件处理，DIR_CHANGE才通知CPU。', '点方向选择按钮但还没有新AB边沿，为什么不应立即触发方向中断或改计数？'),
 'a01': ('展开软件启动采样、转换完成事件、MEM结果与CPU读取，内部逐次逼近只作功能示意。', 'CPU在等待时，谁在完成那12次内部试探？结果最后存在哪里？'),
 'a02': ('将内部参考建立、相同输入电压与数字读数关系分开，先核对输入允许范围。', '输入不变时参考电压改变，读数为什么会变？什么情况下已经越量程？'),
 'a03': ('本课MEM0～MEM3连续采同一通道2，两组采样时间交替；结果槽位数量不等于外部输入通道数量。', '四个结果为何可能不同？它们是否代表四根不同输入线？'),
 'a04': ('沿VREF与DAC初始化、整数换算、数据写入和输出测量，区分初始化使能与再次使能。', '写入1638说明的是数字码还是实测电压？还要用什么证明输出约为目标？'),
 'a05': ('观察阈值码、20mV迟滞配置、两个方向事件及真实LED动作。', '比较器输出为1，是否一定代表板载LED亮？应怎样追到实际引脚？'),
 'a06': ('按正端、输出、外部反馈至负端的顺序形成闭环，保留本课OPEN模式条件。', '没有接通外部反馈时，为什么不能根据动画宣布这是电压跟随器？'),
 'f08': ('电脑发A由UART0真实接收后回显；发?则读取板载S2按键状态和查询次数，再经UART0返回。', '为什么终端必须关闭本地回显？普通字符回显和问号返回按键数据各由哪段代码完成？'),
 'u01': ('CPU按低位优先拆字节，写GPIO并延时；UART硬件收发寄存器不参与。', 'CPU被中断打断会怎样影响本课位宽？硬件UART会有同样的逐位软件延时吗？'),
 'u04': ('从空闲高且及时轮询到低的前提出发；半位确认后在位中心读PA11。代码不捕获准确下降沿，返回-1后main才增加错误计数。', '持续低或从数据中途轮询能保证同步吗？receive_byte返回-1时frame_errors已经增加了吗？'),
 'u02': ('沿UART0关闭配置、BUSCLK与9600分频、8N1帧格式和TXFF检查，追到周期发送0x55及电脑看到U。', 'TXFE已经1而BUSY仍1时，0x55还在哪个硬件部件中？终端何时才会显示U？'),
 'u03': ('按main关闭CTL0、配置LCRH、清RX事件、开IMASK、清NVIC pending、开IRQ、重新使能UART/TXE/RXE，再进入主循环。ISR读RXDATA入ring，主循环提交成功才推进tail。', '允许IRQ以后为何还要重新使能UART？ring[64]为什么只能放63项？'),
 'c01': ('作为选修，沿同一底层工程观察TXFF、TXFE和BUSY，区分CPU提交、FIFO空与整帧结束。', 'TXFF允许提交字节或TXFE表示队列空，能证明停止位已经发完吗？应该测哪里？'),
 'c02': ('按UART RX触发、固定RXDATA、8位搬运、递增gRxPacket[4]及UART完成IRQ闭环。', '为什么源地址不动而目标每次加1？四项共多少字节，由哪个IRQ通知？'),
 'i01': ('软件 I²C 用 GPIO 拉低或释放 SCL/SDA，观察 GY-521 对实际 7 位地址作出的 ACK。', '输出锁存写 1 为何不等于主动驱高？拔下 GY-521 后第九拍会怎样？'),
 'i02': ('软件 I²C 先写 MPU6050 寄存器地址，再重复起始读取 WHO_AM_I；随后读取真实六轴原始量。', '向 0x75 写的是寄存器编号还是传感器数据？末字节 NACK 由谁发出？'),
 'c03': ('硬件 I²C 由外设发出写寄存器地址与读 ID 事务，CPU 负责配置、检查错误和保存读数。', '同样读取 WHO_AM_I，软件 I²C 与硬件 I²C 分别由谁产生 SCL 的每一拍？'),
 'c04': ('硬件 I²C 从 0x3B 连续读取 14 字节，分出加速度、温度和角速度字段；检查重复起始及末字节 NACK。', '为何第一个读字节应 ACK，而最后一个读字节可以 NACK？14 字节怎样组成有符号的原始量？'),
 's01': ('软件 SPI 保持 CS 有效，逐位发送 0x9F，再发送占位字节读取 W25Q64 的 JEDEC ID。', '为什么发送完 0x9F 就抬高 CS，会使后续字节不能继续作为同一条读 ID 命令？'),
 'c05': ('硬件 SPI 用外设移位、同一条线与同一块 W25Q64 读取 JEDEC ID，和软件 SPI 结果对照。', 'CPU 写入发送寄存器之后，实际 SCLK 边沿由谁产生？期间为什么要保持 CS 有效？'),
 'c06': ('硬件 SPI 先在指定测试区域读回，再学习写使能、擦除、页编程、等待忙位及读回检查。', '擦除一个扇区会影响多少数据？为什么命令完成后还必须读回比较？'),
 'c07': ('消息RAM、内部回环、接收过滤、IRQ及CPU读取分别展开；不走真实CANH/CANL。', '内部回环验证了哪些环节？外部收发器和其他节点是否已被验证？'),
 'c08': ('按实际ID=4、DLC=1观察消息请求、外部仲裁、合法帧ACK及无应答分支。', '有ACK能否证明对端应用已点亮LED？接收过滤丢弃与ACK是什么关系？'),
 'd01': ('16项×32位=64字节，沿本课真实DMA通道、源目标递增、完成中断和逐项比较。', '为什么搬完一项地址加4而不是加1？完成后还应比较什么？'),
 'd02': ('沿SYSOSC、PLL稳定、FCC比例核对、分频和受控切换到MCLK，再观察CLKOUT。', '测到CLKOUT频率后，能否直接宣布UART和所有定时器都在这个频率运行？'),
 'd03': ('逐种电源策略看CPU及不同外设时钟，最后用真实唤醒源与电流测量验证。', 'CPU不执行时哪个定时资源还在走？这个结论依据哪项时钟或电源配置？'),
 'd04': ('健康分支约300ms服务，先检查开窗，再重启看门狗计数；MCU不应复位。', '正常服务为什么不等于重新启动整个程序？'),
 'd05': ('保留实验扇区，擦除、不同编程宽度、对齐/ECC、错误检查和调试器读回逐步对照。', '成功LED能证明所有字节都正确吗？为什么要先看链接地址再擦除？'),
 'w01': ('约50ms过早服务违反闭窗，复位后检查原因，旧程序不能继续走成功分支。', '程序明明还活着，为什么太早报平安也会被复位？'),
 'w02': ('约700ms服务晚于超时，先发生复位而不是等到CPU写口令才判断。', '到了700ms旧程序是否还有机会补救？应从什么位置重新观察？'),
 'r01': ('重点看任务创建、各自栈和现场、优先级、运行/阻塞及队列唤醒。', '两个任务都有while(1)，为什么单核CPU没有同时执行两段C？'),
 'r02': ('重点看长度1、每项uint32_t的4字节按值复制、队列满空、超时与返回值。', '发送后修改发送变量，会不会自动改掉队列中已经复制的那一项？'),
 'r03': ('重点看绝对节拍等待、实际运行时间与超期、阻塞后的Idle及tickless条件。', 'vTaskDelayUntil与每轮结束后相对等待相比，为什么更适合保持固定周期？'),
 'car05': ('两路20kHz PWM先离开电机做25%/50%波形验证；STBY保持安全条件。', '示波器确认了哪两路频率和占空比？为什么还不能据此说电机已通过？'),
 'car06': ('单电机架空，分清方向引脚、低占空比、短路制动、滑行与待机的电气动作。', '把PWM设0与拉低STBY是否同一种停机？实际驱动模式由哪些脚共同决定？'),
 'car07': ('沿motor封装追到底层方向与PWM写入，两轮独立，紧急停机共用。', '封装函数返回后，定时器和驱动器分别继续做什么？换向之前为何先撤驱动？'),
 'car08': ('先手转一只输出轮看AB波形，实际只有需要的输入/中断逐步启用。', '一圈AB状态循环是否等于输出轮一整圈？应怎样做标记实测？'),
 'car09': ('完整16格状态转移表；合法邻接为±1，两位一起变只记bad、不猜方向。', '00直接读到11时为什么不能随意补成+2？下一次比较以前一个什么状态开始？'),
 'car10': ('开启第二编码器，分别处理左右接线/方向符号，使两轮向前均计正。', '左右电机镜像安装时，同一个AB顺序为何可能需要不同符号？'),
 'car11': ('输出轮做标记、多圈测CPR并量有效轮径；厂家PPR和四倍频计数先统一口径。', '怎样从多圈计数得到每圈计数，又如何用轮径把计数换成距离？'),
 'car12': ('10ms计数快照与测速、100ms日志及非阻塞队列分开；主循环不等待串口发完整行。', '如果日志阻塞50ms，会错过几个控制周期？怎样测出而不是靠感觉？'),
 'car13': ('单轮P先验证误差和方向，I固定0；真实指令限幅和斜率限制继续生效。', '目标比测量大而电机反向加速，应该先改控制增益还是先核对符号？'),
 'car14': ('双轮PI展开积分候选、限幅、抗饱和及指令斜率；示意电机曲线不是MG310辨识结果。', '输出已经顶到限幅时为什么不能无条件继续积累同方向积分？'),
 'car15': ('累计距离差外环调整左右目标，再由两轮速度PI内环处理；距离与速度不能混用。', '两轮当前速度一样，累计距离仍不同，为什么还需要外环？'),
 'car16': ('以真实运行状态、故障锁存、撤销PWM/STBY、复位与重新确认构成闭环。', '故障消失后能否自动重新起跑？程序里哪项状态或人工动作决定重新开始？'),
}

EXTRA_NEEDLES = {
 'i01': ['SoftI2C_Probe', 'SoftI2C_Init', 'main'],
 'i02': ['SoftI2C_ReadRegs', 'MPU6050_ReadID', 'MPU6050_ReadRaw'],
 'c03': ['HardI2C_ReadRegs', 'MPU6050_ReadID', 'main'],
 'c04': ['HardI2C_ReadRegs', 'MPU6050_ReadRaw', 'main'],
 's01': ['SoftSPI_Init', 'SPI_Begin', 'SPI_TransferByte', 'W25Q64_ReadJedecId'],
 'c05': ['SPI_Begin', 'SPI_TransferByte', 'W25Q64_ReadJedecId'],
 'c06': ['SPI_Begin', 'SPI_TransferByte', 'W25Q64_ReadJedecId', 'W25Q64_EraseSector', 'W25Q64_PageProgram'],
 'z01': ['gpio_output', 'DOUTTGL31_0', 'PINCM[', 'DOESET31_0'],
 'g03': ['DL_SYSTICK_config', 'SysTick_Handler', 'DL_GPIO_togglePins'],
 'u01': ['send_byte', 'bit_delay', 'gpio_write', 'SysTick->LOAD'],
 'u04': ['receive_byte', 'good_frames', 'send_byte', 'gpio_read'],
 'u02': ['UART0_BasicInit', 'UART0->IBRD', 'UART0->LCRH', 'UART0->STAT', 'UART0->TXDATA', 'gSentCount'],
 'c01': ['UART0_BasicSend', 'UART0->STAT', 'UART0->TXDATA', 'gSendFailures'],
 'f08': ['handle_byte', 'button_pressed', 'gQueryCount', 'uart_get', 'UART0->RXDATA'],
 'u03': ['ring[head]', 'tail', 'dropped', 'UART0->CTL0'],
 'c02': ['DL_DMA_setSrcAddr', 'DL_DMA_setDestAddr', 'UART_PACKET_SIZE', 'DL_UART_MAIN_IIDX_DMA_DONE_RX'],
 'car05': ['CAR_STAGE', 'pwm_write(0,250)', 'pwm_write(1,500)', 'motor_init'],
 'car06': ['motor_set', 'motor_brake', 'motor_coast', 'motor_standby'],
 'car07': ['motor_set', 'motor_standby', 'pwm_write'],
 'car10': ['ENCODER_SIGN_LEFT', 'ENCODER_SIGN_RIGHT', 'encoder_snapshot'],
 'car11': ['COUNTS_PER_WHEEL_REV_LEFT', 'WHEEL_DIAMETER_MM_LEFT', 'encoder_snapshot'],
 'car12': ['encoder_snapshot', 'control_ticks', 'log_frame', 'if(now%10U==0)'],
 'car13': ['pi_update', 'PWM_LIMIT', 'PWM_SLEW'],
 'car14': ['pi_update', 'proposed', 's->integral=clip', 'PWM_SLEW'],
 'car15': ['distance', 'STRAIGHT_GAIN', 'pi_update'],
 'car16': ['fault=true', 'motor_standby', 'COMMAND_TIMEOUT_TICKS', 'CAR_HARDWARE_CONFIRMED'],
 'd05': ['MAIN_BASE_ADDRESS', 'DL_FlashCTL_eraseMemoryFromRAM', 'DL_FlashCTL_programMemoryFromRAM',
         'gErrorType', '.ramfunc :', 'pui32Src = &__ramfunct_load__'],
}

def build_depth(c, projects):
    if not c.get('animation'):
        return None
    cid, family = c['id'], c['animation']
    if cid not in FOCUS or family not in FAMILIES:
        raise ValueError('Animated course needs an explicit depth review: ' + cid)
    chain, needles, headers = FAMILIES[family]
    chain = list(chain)
    if cid == 'g03':
        chain = [('装入内核计时参数', 'LOAD是重装值，VAL是当前计数，CTRL决定计数、时钟来源及中断开关；按实际时钟换算时间。'),
                 ('内核计时器到0', 'SysTick由硬件计数，到边界才产生节拍事件；CPU不是每一拍执行一次减法。'),
                 ('中断更新软件时间', 'SysTick_Handler按源码更新软件变量，主循环据此安排工作；它不占用一个TimerG实例。')]
        headers = ['m0p/dl_systick.h']
    if cid in ['u01', 'u04']:
        chain = [('按本课GPIO方向接线', 'PA10由CPU写电平，PA11由CPU读输入；没有启用硬件UART来替CPU收发。'),
                 ('CPU安排位时间', '发送按低位优先取位，接收先确认起始，再等到位中心采样。软件延时受到时钟、指令开销和中断影响。'),
                 ('检查完整帧再处理', '8N1包括起始位、8个数据位和完整停止位；错误帧不能当作成功字符处理。')]
        headers = ['dl_gpio.h']
    if cid in ['u02', 'c01']:
        chain = [('先配好UART0', '关UART0后选32MHz BUSCLK，设置9600波特、8数据位、无校验和1停止位，再使能外设与发送方向。'),
                 ('先查TXFF再提交', 'TXFF为0才向TXDATA写0x55；写入只是CPU提交，发送FIFO与串行器继续独立工作。'),
                 ('沿PA10观察完整帧', 'UART0把起始位、低位优先的8个数据位和停止位依次送出，终端在收到完整字节后显示U。')]
    if cid == 'f08':
        chain = [('UART0先收到电脑字节', 'PA11输入由UART0硬件恢复位节拍，RXFE=0表示已有完整字符，CPU读取RXDATA后才处理命令。'),
                 ('根据收到的字节走不同分支', '普通字节回发本字节；问号分支读取板载S2/PB21并增加查询次数，把变化数据组合成短回复。'),
                 ('经TXDATA把回复发回电脑', 'CPU提交每个回复字节，UART0硬件输出8N1；关闭终端本地回显，观察到的字符才可作为板端结果。')]
    if cid == 'g06':
        chain = [chain[0], ('QEI硬件判断方向', '本课AB输入接到单个定时器QEI逻辑；普通边沿由硬件处理，方向变化事件才使CPU读取方向。'),
                 ('把概念与小车实现分开', '图中的累计计数是概念说明。本课没有实现小车双轮GPIO查表、bad计数或CPR标定；这些在小车对应关卡学习。')]
    if cid.startswith('car'):
        headers = []
    own = [f for f in projects.get(c.get('practice'), {}).get('files', []) if f['name'].endswith(('.c', '.h', '.ld'))]
    # Attached board helpers in official samples may be unused: never cite them as
    # the sample's executed implementation merely because they contain a token.
    if any(f['name'].endswith('/ti_msp_dl_config.c') for f in own):
        own = [f for f in own if f['name'].startswith(c['practice'] + '/') or (cid == 'd05' and f['name'] == '公共/startup.c')]
    own.sort(key=lambda f: (0 if f['name'].startswith((c.get('practice') or '') + '/') else 1 if f['name'].startswith('小车公共/') else 2,
                            f['name'].endswith('.h')))
    if not own and c.get('sourceCode'):
        official = ROOT / '实验工程' / c['sourceFile']
        if not official.is_file():
            raise ValueError('Missing official source: ' + str(official))
        # The older reading view had stripped comment lines, so its line numbers
        # differed from the actual downloadable file. Use the real file in both.
        c['sourceCode'] = official.read_text(encoding='utf8')
        own = [dict(key=None, name=c['sourceFile'], url='/examples/' + c['sourceFile'], code=c['sourceCode'])]
    anchors, seen = [], set()
    for needle in EXTRA_NEEDLES.get(cid, needles):
        found = False
        for f in own:
            for index, line in enumerate(f['code'].splitlines()):
                stripped = line.lstrip()
                if needle not in line or stripped.startswith(('//', '/*')) or re.match(r'^\*(?:\s|/)', stripped):
                    continue
                identity = (f['name'], index)
                if identity not in seen:
                    anchors.append(dict(fileKey=f['key'], name=f['name'], url=f['url'], line=index + 1,
                                        symbol=needle, code=line.strip()))
                    seen.add(identity)
                found = True
                break
            if found:
                break
    if not anchors:
        raise ValueError('No real source anchor for ' + cid)
    driverlib = [dict(name=name, url='/sdk/ti/driverlib/' + name) for name in headers
                 if (ROOT / '固件依赖/SDK/source/ti/driverlib' / name).is_file()]
    scope = '单步显示逻辑事件，移动只是帮助看清关系；CPU指令耗时、模拟误差和板端结果需要实际测量。'
    if cid.startswith('car'):
        scope = '默认固件仍受硬件确认与标定条件约束；示例运动只解释条件成立后的关系，不确认MG310电气参数、CPR或轮径。'
    if family == 'rtos':
        scope = '随包提供本课应用源码；内核保存现场等只作通用原理解释，未附完整FreeRTOS移植实现，不虚构可读的硬件任务寄存器。'
    if cid == 'c04':
        scope = '本课以 GY-521 连续读取为教学目标；动画按逻辑事件展示，14 字节内容和时序仍需通过购得模块在实物上验证。'
    return dict(version=1, focus=FOCUS[cid][0], checkpoint=FOCUS[cid][1],
                chain=[dict(title=a, body=b) for a, b in chain], anchors=anchors,
                driverlib=driverlib, scope=scope)
