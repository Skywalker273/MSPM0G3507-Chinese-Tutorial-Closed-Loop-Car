'use strict';
/* Extra scenes read the existing project; they never write firmware or invent board measurements. */
window.PeripheralScenes=(()=>{
 const families={a04:'dac',a05:'comparator',a06:'opa',d02:'clock',d05:'flash',r01:'rtos',r02:'rtos',r03:'rtos'};
 const labels={dac:['CPU / DAC_value','DAC控制CTL0.ENABLE','DAC码值DATA0','参考与模拟转换','PA15输出 / 仪表'],comparator:['外部PA26正端输入','内部阈值DAC8','比较器 / 迟滞','CPU中断 / LED'],opa:['PB19正端输入','OPA1模拟放大器','PA16输出电压','PA17负端 / 外部反馈','CPU控制配置'],clock:['内部振荡器SYSOSC','PLL与输出分频','核对后选择主时钟','CPU / 外设 / 测试脚'],flash:['CPU检查地址和数据','Flash命令控制器','保留的实验扇区','CPU / 调试器核对'],rtos:['CPU / 发送任务Tx','内核调度 / 系统节拍','1项队列 / 每项4字节','CPU / 接收任务Rx']};
 const family=c=>families[c?.id]||null;
 function events(c,project){
  const f=family(c);if(!f)return [];
  const source=(project?.files||[]).map(x=>x.code).join('\n')+'\n'+(c.sourceCode||'');
  const list=[],flagNames={dac:['CPU计算','目标码已写入','DAC已使能','可观察目标输出'],comparator:['比较输出高','外设事件待处理','CPU执行中断','LED输出为低'],opa:['输入已施加','放大器使能','反馈已接通','理想跟随状态'],clock:['SYSOSC参考','PLL稳定','FCC通过','MCLK已切换'],flash:['扇区允许写入','擦除已完成','四次编程完成','可读回核对'],rtos:['Tx运行','Rx运行','队列有项','Idle可运行']}[f];
  const add=(label,flags,code,detail,from,to,actor,data,kind='control')=>list.push({label,signals:Object.fromEntries(flagNames.map((n,i)=>[n,flags[i]])),code,detail,flow:{labels:labels[f],from,to,actor,data,kind,why:detail}});
  const define=(name,fallback)=>{const m=new RegExp('#define\\s+'+name+'\\s+\\(?\\s*(0x[0-9A-Fa-f]+|\\d+)').exec(source);return m?Number(m[1]):fallback;};
  if(f==='dac'){
   const ref=define('DAC12_REF_VOLTAGE_mV',2500),target=define('DAC12_OUTPUT_VOLTAGE_mV',1000),code=Math.floor(target*4095/ref);
   add('复位、上电，再等待内部参考稳定',[0,0,0,0],'SYSCFG_DL_initPower();\nSYSCFG_DL_VREF_init();',`先让DAC和VREF寄存器可以访问，再建立${ref}mV参考。VREF像换算电压用的尺子；配置函数包含delay_cycles(VREF_READY_DELAY)，不是刚打开就假定电压已稳定。`,0,3,'CPU配置与等待参考',ref+'mV');
   add('初始化函数里已经打开DAC',[0,0,1,0],'DL_DAC12_init(DAC0, (DL_DAC12_Config *) &gDAC12Config);\nDL_DAC12_enable(DAC0);','这两句在SYSCFG_DL_DAC12_init内：12位二进制、输出放大器打开、FIFO关闭、DMA关闭，最后设置CTL0.ENABLE。回到main之前DAC就已使能，初始输出不能误当成目标电压。',0,1,'CPU / DAC配置','已使能');
   add('CPU把目标电压换算为12位码',[1,0,1,0],'DAC_value = (DAC12_OUTPUT_VOLTAGE_mV * 4095) / DAC12_REF_VOLTAGE_mV;',`真实源码以${target}×4095÷${ref}作整数计算，得到${code}。12位可保存0～4095；这个数字是设置值，单位不是mV，计算结果也不是实测电压。`,0,0,'CPU整数计算',String(code));
   add('CPU只把码值写入DATA0',[0,1,1,0],'DL_DAC12_output12(DAC0, DAC_value);\n/* dl_dac12.h内部：dac12->DATA0 = (dataValue & DAC12_DATA0_DATA_VALUE_MASK); */',`CPU把${code}写进DAC0.DATA0的有效12位。本课FIFO关闭，因此没有一串排队采样；这是直接更新DAC设置。它与ADC用来读取转换结果的MEM寄存器用途不同。`,0,2,'CPU写DAC0.DATA0',String(code),'data');
   add('main再次enable，保持已经打开的使能位',[0,1,1,0],'DL_DAC12_enable(DAC0);','main又执行一次enable，仍由CPU设置CTL0.ENABLE；不是此时才第一次开启。重复设置使能位也不能代替输出建立时间，下面单独看模拟电路的响应。',0,1,'CPU写使能位','保持使能');
   add('模拟电路根据码值和参考调整输出',[0,1,1,1],'/* DAC模拟电路连续建立输出；无CPU逐点执行的C语句。 */','已经使能的DAC根据DATA0和参考电压，把PA15输出调整到目标附近。电压需要建立时间，负载也会影响结果；动画只说明这个因果关系，不按网页每拍去模拟真实建立时间。',3,4,'DAC模拟电路','接近目标','derived');
   add('CPU等待，仪表测量PA15对GND',[0,1,1,1],'__WFI();','VREF的误差、DAC误差、输出放大器和负载都会影响读数。先空载或用高输入阻抗仪表测PA15对GND，再只改一个目标值比较；画面中的理想状态不代替实测，也不能用DAC脚直接给电机供电。',4,4,'仪表测量 / CPU等待','核对电压');
  }else if(f==='comparator'){
   const ref=define('COMP_INST_REF_VOLTAGE_mV',2500),target=define('COMP_INST_DAC8_OUTPUT_VOLTAGE_mV',1000),code=Math.floor(target*255/ref);
   add('先让PA26低于门槛，再初始化两条输入通路',[0,0,0,0],'DL_COMP_refVoltageInit(COMP_INST, (DL_COMP_RefVoltageConfig *) &gCOMPVRefConfig);','本演示从输入低于下门槛开始。PA26接正端，内部参考DAC8接负端；比较器只判断哪边高。当前POS输入和NEG参考选择以实际配置为准，旧README的IN0−文字不替代接线表。',3,1,'CPU配置比较通路','正/负端');
   add('把目标门槛换成DAC8码，再写CTL3字段',[0,0,0,0],'dacValue = (COMP_INST_DAC8_OUTPUT_VOLTAGE_mV * 255) / COMP_INST_REF_VOLTAGE_mV;\nDL_COMP_setDACCode0(COMP_INST, dacValue);\nDL_COMP_enable(COMP_INST);',`本课参考${ref}mV，目标约${target}mV，源码算出码值${code}。DriverLib把它写入COMP0.CTL3.DACCODE0；这是阈值设置，不是采到一个输入电压。SYSCFG中已使能比较器，main再次enable；实际门槛还受码值量化与20mV迟滞影响。`,3,1,'CPU写参考DAC码',String(code),'data');
   add('打开CPU通知入口，再进入等待',[0,0,0,0],'NVIC_EnableIRQ(COMP_INST_INT_IRQN);\nDL_SYSCTL_enableSleepOnExit();\n__WFI();','外设两种边沿通知已经在配置中打开，NVIC再允许CPU响应。SleepOnExit让中断处理完后继续睡眠；比较器仍按本课STOP0策略工作，不需要主循环不停测量。',3,3,'CPU配置中断与等待','等待边沿');
   add('输入越过上门槛，硬件先记录边沿事件',[1,1,0,0],'/* 外部输入变化；COMP0硬件产生OUTPUT_EDGE事件 */','输入电压缓慢升高，比较输出变高，外设先记下事件。此时CPU还未执行中断函数；事件是一条通知，不是一个ADC数值。图中电平是状态示意，不是实际电压曲线。',0,2,'COMP0比较硬件','输出上升','signal');
   add('CPU读取IIDX来源，再拉低LED输出',[1,0,1,1],'switch (DL_COMP_getPendingInterrupt(COMP_INST)) {\ncase DL_COMP_IIDX_OUTPUT_EDGE:\n    DL_GPIO_clearPins(GPIO_LEDS_PORT, GPIO_LEDS_USER_LED_1_PIN);\n    break;\n}', 'DriverLib读取COMP0.CPU_INT.IIDX，找到并应答当前待处理来源，然后CPU写GPIO输出锁存。低有效LED因此点亮；比较器输出、IRQ通知和LED引脚是三个不同环节。',2,3,'CPU / GROUP1_IRQHandler','EDGE','notification');
   add('中断结束，迟滞区内小幅回落仍保持原输出',[1,0,0,1],'/* 配置：gCOMPConfig.hysteresis = DL_COMP_HYSTERESIS_20 */','刚翻到高之后，输入小幅回落但还没越过下门槛，输出仍保持高。上升和下降各有门槛，因此能减少噪声造成的来回翻转；不能把20mV直接猜成相对名义门槛对称的±10mV。',0,2,'COMP迟滞 / CPU继续睡眠','保持','signal');
   add('继续降低，越过下门槛后先产生反向事件',[0,1,0,1],'/* COMP0输出下降，OUTPUT_EDGE_INV事件先等待CPU处理 */','比较输出已经变低，LED还维持上次的低输出；等CPU处理新通知才改变GPIO。这样能分清“硬件比较已变”和“中断代码执行到”不是同一瞬间。',2,3,'COMP0硬件通知','下降事件','notification');
   add('CPU处理反向来源，把LED输出设置为高',[0,0,1,0],'case DL_COMP_IIDX_OUTPUT_EDGE_INV:\n    DL_GPIO_setPins(GPIO_LEDS_PORT, GPIO_LEDS_USER_LED_1_PIN);','读取IIDX确认反向来源后，CPU把PA0的输出设置为高。PA0是开漏，这表示释放；实际高电平依赖板上正确上拉。LED熄灭后CPU可再次睡眠，下一次输入变化再通知它。',3,3,'CPU / GROUP1_IRQHandler','EDGE_INV');
   add('中断退出，再等下一次模拟变化',[0,0,0,0],'/* SleepOnExit有效：中断结束后继续睡眠 */','反向事件已应答，GPIO保持释放状态。CPU回到等待，比较器继续工作；下一次真正的输入变化才产生下一次通知。',3,3,'CPU退出中断 / COMP继续工作','继续等待');
  }else if(f==='opa'){
   add('断电接好三条通路，反馈先接好',[0,0,1,0],'/* 断电接线：PB19正端输入；PA16 OUT反馈到PA17 IN1− */','先将信号源关闭或设为0V，按板图设置J15，并把输出反馈到负端，再上电。PB19、PA17、PA16是三个不同节点；J3.29的选择接点不能当无条件短接。反馈在上电前接好，避免把带电接线当成实验步骤。',2,3,'学习者 / 断电接线','外部导线');
   add('CPU初始化OPA1的电源与通道',[0,0,1,0],'SYSCFG_DL_OPA_0_init();\n/* 内部调用DL_OPA_init(OPA_0_INST, &gOPA_0Config0) */','main进入SYSCFG_DL_init，实际调用的函数名是SYSCFG_DL_OPA_0_init。PSEL选正端IN0，NSEL选负端IN1；MSEL=OPEN不在芯片内部闭合反馈，所以外部反馈仍是必需条件。',4,1,'CPU配置OPA1','输入选择');
   add('使能输入范围功能和放大器',[0,1,1,0],'DL_OPA_enableRailToRailInput(OPA_0_INST);\nDL_OPA_enable(OPA_0_INST);','这两句也在初始化函数中。轨到轨输入是输入范围功能，不保证输出一定能贴到电源两端；输入共模范围、输出摆幅和负载仍按数据手册核对。到这一步，放大器已开启，反馈已接好。',4,1,'CPU使能 / OPA模拟电路','已开启');
   add('施加允许范围内的输入电压',[1,1,1,0],'/* 外部信号源缓慢改变PB19电压；无CPU逐点赋值 */','上电并确认连接后，再从0V缓慢调高输入。以下把持续发生的模拟反馈拆开看；并不表示运放真的每隔网页一拍才算一次，也不是CPU读取输入后再输出同一个数。',0,1,'外部信号 / OPA正端','输入电压','signal');
   add('正负端的差使输出向减小误差的方向变化',[1,1,1,0],'/* OPA模拟电路响应V+与V−的差；不是C循环 */','若正端暂时高于反馈负端，放大器倾向于抬高输出；反之倾向于降低输出。这里不虚构一个保存这次电压差、可供软件读取的寄存器。',1,2,'OPA模拟放大器','输出调整','signal');
   add('变化后的输出沿外部导线回到负端',[1,1,1,0],'/* 外部反馈：PA16 OUT → PA17 IN1− */','返回的是输出节点的模拟电压。它让负端朝正端靠近，从而减小刚才的差；数据路径不能画成正端直接写到反馈寄存器。',2,3,'真实反馈导线','输出反馈','signal');
   add('反馈持续作用，在可用范围内形成近似跟随',[1,1,1,1],'/* 负反馈持续工作；main无需逐点干预 */','差被减小后，输出接近输入，这就是缓冲或电压跟随。跟随不是理想的绝对相等：电压变化太快、输出贴近电源、负载过重或反馈断开，都会破坏这个近似。',3,1,'OPA连续负反馈','输入≈输出','signal');
   add('CPU执行WFI，测输入和输出验证',[1,1,1,1],'__WFI();','CPU等待时，模拟电路仍按本课配置工作。用高阻仪表同时核对PB19输入和PA16输出对GND的电压，先空载再加已知负载；测到的误差和条件记在课末，动画不会自动记成实物通过。',2,2,'仪表 / 学习者','测量比较');
  }else if(f==='clock'){
   const freq=define('CPUCLK_FREQ',0);
   add('先为升频准备Flash等待周期',[1,0,0,0],'DL_SYSCTL_setFlashWaitState(DL_SYSCTL_FLASH_WAIT_STATE_2);\nDL_SYSCTL_setSYSOSCFreq(DL_SYSCTL_SYSOSC_FREQ_BASE);','CPU从Flash取指需要时间，主频提高前先按本课配置设置2个等待周期。然后以32MHz SYSOSC作为参考；改CPUCLK_FREQ宏本身不会让硬件自动升频。',3,0,'CPU准备取指与参考','32MHz');
   add('先分频、倍频，再分别分出PLL输出',[1,0,0,0],'DL_SYSCTL_configSYSPLL((DL_SYSCTL_SYSPLLConfig *) &gSYSPLLConfig);','本课pDiv=/2，qDiv字段=9表示反馈倍数10：32÷2×10得到160MHz内部VCO；CLK2X支路再经×2和/4得到80MHz，CLK1经/4得到40MHz。rDivClk2x=3与rDivClk1=1的编码含义不同，不能把字段值直接当除数。依据本地TRM第246～247页。',3,1,'CPU写PLL配置 / PLL电路','80 / 40MHz');
   add('DriverLib里已使能PLL并等待GOOD',[1,1,0,0],'/* DL_SYSCTL_configSYSPLL内部： */\nDL_SYSCTL_enableSYSPLL();\nwhile ((DL_SYSCTL_getClockStatus() & SYSCTL_CLKSTATUS_SYSPLLGOOD_MASK) != DL_SYSCTL_CLK_STATUS_SYSPLL_GOOD) {}','配置函数内部会先确认PLL已关闭，再配置、使能并等待稳定。GOOD表示启动状态满足条件；本课针对SYSPLL_ERR_01还要继续做FCC比例检查，不能到这里就提前切换。',1,1,'PLL硬件 / CPU轮询','GOOD');
   add('FCC测两路时钟，用比例复查锁定',[1,1,1,0],'while (SYSCFG_DL_SYSCTL_SYSPLL_init() == false) {\n    DL_SYSCTL_disableSYSPLL();\n    DL_SYSCTL_enableSYSPLL();\n    /* 再等待GOOD，返回重测 */\n}', 'FCC分别用LFCLK作时间基准，测SYSPLLCLK1和SYSOSC。40÷32×1000=1250，源码按约±0.3%窗口核对这个比值；未通过就重启并重测。当前显示通过分支；原例程重试可能一直不退出，不能将其视为有限超时恢复。',1,2,'FCC计数 / CPU核对','比例1250');
   add('核对通过后才切换MCLK',[1,1,1,1],'DL_SYSCTL_setULPCLKDivider(DL_SYSCTL_ULPCLK_DIV_2);\nDL_SYSCTL_setMCLKSource(SYSOSC, HSCLK, DL_SYSCTL_HSCLK_SOURCE_SYSPLL);',`本工程CPUCLK_FREQ=${freq?freq/1e6+'MHz':'待核对'}，MCLK选PLL的CLK2X；ULPCLK再/2。CPU和外设不一定使用同一条分支，UART、PWM、延时都要重新按各自时钟计算。`,3,2,'CPU切换 / 时钟树','MCLK 80MHz');
   add('PA14输出的是40MHz，不能当成80MHz MCLK',[1,1,1,1],'DL_SYSCTL_enableExternalClock(DL_SYSCTL_CLK_OUT_SOURCE_SYSPLLOUT1, DL_SYSCTL_CLK_OUT_DIVIDE_DISABLE);','本课CLKOUT选择SYSPLLCLK1，所以PA14/PINCM36应观察40MHz，CPU的MCLK仍是80MHz。官方README明确两者相差一倍；示波器带宽、探头和接地条件也要满足测量要求。',1,3,'时钟输出硬件','PA14 40MHz','signal');
   add('定时器再给一个较慢的测量点',[1,1,1,1],'NVIC_EnableIRQ(TIMER_0_INST_INT_IRQN);\nDL_TimerG_startCounter(TIMER_0_INST);','本课TIMER_0_INST实际是TIMA0，LOAD=19530。按本配置计数时钟39062.5Hz，周期约(19530+1)÷39062.5≈0.5秒；每次零事件中断翻转LED，完整亮灭周期约1秒。GPIO翻转频率、完整波形频率与CPU主频要分别记录。',3,3,'TIMA0计时 / CPU中断','约0.5秒');
  }else if(f==='flash'){
   const base=define('MAIN_BASE_ADDRESS',0x1000),address='0x'+base.toString(16).toUpperCase();
   add('先核对实验扇区与应用链接空间分离',[0,0,0,0],'/* application.ld: 应用只用0x0000～0x0FFF；MAIN_BASE_ADDRESS=0x00001000 */',`本工程实验地址${address}在MAIN区域，整块目标扇区必须留给实验。Flash掉电保留，扇区擦除影响一整块地址；它不像SRAM变量可以随便覆盖。先看链接图，再运行；本动画不会执行芯片擦写。`,0,2,'学习者 / 链接器核对',address);
   add('解除指定实验扇区的保护',[1,0,0,0],'DL_FlashCTL_unprotectSector(FLASHCTL, MAIN_BASE_ADDRESS, DL_FLASHCTL_REGION_SELECT_MAIN);','CPU只给这块实验扇区临时打开擦写许可，还没有改变存储内容。后面每次编程前还会再次解除保护；不能假定首次解锁后一直可写。',0,1,'CPU写保护控制','允许本次操作');
   add('设置擦除命令与地址，由RAM执行关键步骤',[1,0,0,0],'gCmdStatus = DL_FlashCTL_eraseMemoryFromRAM(FLASHCTL, MAIN_BASE_ADDRESS, DL_FLASHCTL_COMMAND_SIZE_SECTOR);','往下展开dl_flashctl.c：先写GEN.CMDTYPE选择扇区擦除，再设置命令地址，最后调用executeCommandFromRAM执行并等待完成。RAM是运行这段关键代码的位置；被擦除的目标仍然是Flash，不能把这一步画成数据搬到RAM。',1,2,'CPU / Flash命令控制器','擦除请求');
   add('检查擦除状态，不能凭直接读FF判断空白',[0,1,0,0],'if (gCmdStatus == DL_FLASHCTL_COMMAND_STATUS_FAILED) {\n    gErrorType = ERROR_ERASE;\n}','本图继续成功分支。MSPM0擦除态的直接读出不确定，不能拿读到FF当作空白证明；TRM第596页要求用BLANKVERIFY命令判断空白。本例检查擦除返回状态后再编程，失败时gErrorType会阻止后续写入。不要把其他芯片的擦除后读FF经验直接套进来。',2,3,'Flash完成 / CPU分支判断','PASSED','notification');
   add('8位：再次解锁，把0x11写到0x1000',[0,1,0,0],'DL_FlashCTL_unprotectSector(FLASHCTL, MAIN_BASE_ADDRESS, DL_FLASHCTL_REGION_SELECT_MAIN);\ngCmdStatus = DL_FlashCTL_programMemoryFromRAM8WithECCGenerated(FLASHCTL, MAIN_BASE_ADDRESS, &gData8);','API按8位数据装载GEN.CMDDATA0，设置命令类型、字节使能和目标地址，再由RAM中的执行步骤启动Flash控制器。数据来自gData8，不是把整个变量地址本身写进去；ECC纠错信息由硬件生成。返回后该次保护重新生效。',0,2,'CPU提交数据 / Flash硬件','0x11 → 0x1000','data');
   add('16位：下一次写入从0x1008开始',[0,1,0,0],'if (gCmdStatus == DL_FLASHCTL_COMMAND_STATUS_FAILED) gErrorType = ERROR_8BIT_W;\n/* 以下仅在gErrorType == NO_ERROR时执行，并再次unprotect */\ngCmdStatus = DL_FlashCTL_programMemoryFromRAM16WithECCGenerated(FLASHCTL, MAIN_BASE_ADDRESS + 8, &gData16);','Flash字是8字节。虽然本次只写16位，也从下一个8字节对齐地址开始，让每次数据与ECC占用自己的Flash字。按地址递增逐字节看：0x1008和0x1009为22 22，这个已编程Flash字中的未选中字节，按官方例程预期为FF；这是编程后的字，不是直接读取原始擦除字。',0,2,'CPU / Flash硬件','0x2222 → 0x1008','data');
   add('32位：在0x1010写入0x33333333',[0,1,0,0],'/* 上一次成功后再次unprotect；失败则跳过 */\ngCmdStatus = DL_FlashCTL_programMemoryFromRAM32WithECCGenerated(FLASHCTL, MAIN_BASE_ADDRESS + 16, &gData32);','第三次写入用32位数据，地址继续加8。每次都检查gCmdStatus并在失败时保留对应gErrorType；不是把一次成功状态沿用到后面所有写入。',0,2,'CPU / Flash硬件','32位 → 0x1010','data');
   add('64位：两次装载32位数据，执行一次Flash字编程',[0,1,1,1],'gCmdStatus = DL_FlashCTL_programMemoryFromRAM64WithECCGenerated(FLASHCTL, MAIN_BASE_ADDRESS + 24, &gDataArray64[0]);\nif (gCmdStatus == DL_FLASHCTL_COMMAND_STATUS_FAILED) gErrorType = ERROR_64BIT_W;','数据数组为{0xABCDEF00, 0x12345678}，装入CMDDATA0/1后执行一次64位Flash字编程。图中选择该次也成功的分支，四次编程才算完成。按小端、地址递增逐字节看0x1018～0x101F，应为00 EF CD AB 78 56 34 12；调试器按32位显示时字节排列看起来会不同。',0,2,'CPU装载 / Flash硬件','64位 → 0x1018','data');
   add('成功灯只表示命令流程通过',[0,1,1,1],'if (gErrorType == NO_ERROR) {\n    DL_GPIO_togglePins(GPIO_LEDS_PORT, GPIO_LEDS_USER_LED_1_PIN | GPIO_LEDS_USER_TEST_PIN);\n}\n/* 失败分支：__BKPT(0)，检查gErrorType */','默认例程成功后循环翻转LED和USER_TEST，失败进入断点观察；它没有自动逐项比较所有数据。命令状态通过、应用显示成功和真正读回吻合，是三种不同的检查。',1,3,'CPU检查命令状态','流程通过','notification');
   add('手动用调试器读回四个已编程的Flash字',[0,1,1,1],'/* 此步由调试器读内存，不是例程已经执行的C比较循环。 */','按字节读回四个已编程的Flash字，对照数据、地址和FF填充。若另写CPU读回代码，还要按TRM处理缓存/预取，避免旧缓存干扰；最后把实测结果记到课末。网页移动标记仅说明调试读取路径，不会读取真实开发板。',2,3,'外部调试器 / 学习者','手动读回比较','data');
  }else if(f==='rtos'){
   const create='xQueue = xQueueCreate(mainQUEUE_LENGTH, sizeof(uint32_t));',receive='xQueueReceive(xQueue, &ulReceivedValue, portMAX_DELAY);',send='xQueueSend(xQueue, &ulValueToSend, 0U);',delay='vTaskDelayUntil(&xNextWakeTime, mainQUEUE_SEND_FREQUENCY_MS);';
   const pulse='DL_GPIO_togglePins(GPIO_LEDS_PORT, GPIO_LEDS_USER_LED_1_PIN);\nvTaskDelay(xShortBlock);';
   if(c.id==='r01'){
    add('硬件初始化后创建1项的软件队列',[0,0,0,0],create,'main.c先初始化硬件，再进入main_blinky。队列容量是1项，每项sizeof(uint32_t)=4字节；它位于SRAM。接下来按configUSE_PREEMPTION=1的抢占式配置演示，实际完整SDK配置要同时核对。',0,2,'CPU / 内核创建队列','1项×4字节');
    add('创建Rx和Tx，但创建不等于已经在运行',[0,0,0,0],'xTaskCreate(prvQueueReceiveTask, "Rx", configMINIMAL_STACK_SIZE, (void *)mainQUEUE_RECEIVE_PARAMETER, mainQUEUE_RECEIVE_TASK_PRIORITY, NULL);\nxTaskCreate(prvQueueSendTask, "TX", configMINIMAL_STACK_SIZE, (void *)mainQUEUE_SEND_PARAMETER, mainQUEUE_SEND_TASK_PRIORITY, NULL);','每个任务有自己的栈和任务控制信息，保存局部变量、返回位置及暂停现场。Rx优先级是Idle+2，Tx是Idle+1；优先级数值越大越高。这里应核对内存和创建结果，不能把创建调用直接算作任务已成功运行。',1,1,'CPU / 内核创建任务','两份任务现场');
    add('启动调度，只让一个任务先使用CPU',[0,1,0,0],'vTaskStartScheduler();','两个任务都已就绪，调度器先选优先级较高的Rx。单核CPU只有一套正在执行的寄存器现场；两个任务并不真的同时执行两条C语句。启动失败时不会进入这条正常运行链。',1,3,'内核调度器','先运行Rx');
    add('Rx遇到空队列，阻塞让出CPU',[0,0,0,0],receive,'暂时没有数据，内核把Rx放到等待队列数据的列表。阻塞的任务不反复执行这句轮询，也不占CPU；portMAX_DELAY只有在相应FreeRTOS配置下才表示无限等待。',3,1,'Rx调用 / 内核阻塞','Rx等待');
    add('保存Rx现场，恢复Tx现场再继续',[1,0,0,0],'/* Cortex-M0/M0+移植层的上下文切换原理；不是用户再调用一次任务函数 */\n/* 保存当前任务寄存器/栈指针，选择下一任务，再恢复它的现场。 */','在通用Cortex-M0/M0+移植中，异常入栈先保存一部分现场，PendSV例程再保存R4～R11等、切换任务栈并恢复。这样以后Rx能从等待处继续；具体移植代码按完整SDK版本查看，不虚构现场的寄存器地址。',1,0,'内核 / Cortex-M0/M0+移植层','切换到Tx');
    add('Tx记录基准，再阻塞到下一秒',[0,0,0,1],'xNextWakeTime = xTaskGetTickCount();\n'+delay,'Tx以当前tick作第一次周期基准，再等待1000ms对应的tick数。Rx等数据，Tx等时间，两个应用任务都阻塞后Idle才有机会运行；Idle运行不自动等于芯片已经进入某种低功耗。',0,1,'Tx调用 / 节拍调度','等1秒');
    add('Tx到期运行，复制100到队列',[1,0,1,0],send,'到期先使Tx就绪，调度到它后才执行发送。内核把100的4字节副本放进队列，并让等数据的Rx就绪；此刻先看拷贝完成、尚未切换到Rx的状态。',0,2,'Tx / 内核复制','数值100','data');
    add('高优先级Rx取得CPU并取出这一项',[0,1,0,0],receive,'抢占式配置下，新就绪的Rx比Tx优先级高，可以在Tx的发送调用返回前抢占。内核把数值交给ulReceivedValue，队列格子腾空；这是SRAM中的软件队列操作。',2,3,'内核切换 / Rx接收','数值100','data');
    add('Rx翻转LED，等待50ms后暂时回到Tx',[1,0,0,0],'if (ulReceivedValue == 100UL) {\n    '+pulse.replaceAll('\n','\n    ')+'\n}', '只有收到100才进入LED分支。Rx阻塞50ms后，刚才被抢占的Tx仍然就绪，CPU先回到Tx；不能直接把这一步画成Idle已经运行。',3,1,'Rx阻塞 / 调度回Tx','50ms等待');
    add('Tx从发送调用返回，再等待下个周期',[0,0,0,1],delay,'Tx继续完成刚才的发送调用，再回到循环开头按原周期基准等待。此时Rx在短延时，Tx在周期延时，Idle才可以运行。',0,1,'Tx调用 / Idle可运行','各自等待');
    add('50ms到期，Rx第二次翻转再等待消息',[0,0,0,1],'DL_GPIO_togglePins(GPIO_LEDS_PORT, GPIO_LEDS_USER_LED_1_PIN);\nulReceivedValue = 0U;\nxQueueReceive(xQueue, &ulReceivedValue, portMAX_DELAY);','Rx短延时到期后被调度，第二次翻转结束LED脉冲，清自己的接收变量，然后再次因空队列阻塞。队列取出、变量清零、LED变化是三个不同动作；下次Tx发送再开启下一轮。',3,1,'Rx短暂运行后阻塞','等待下一项');
   }else if(c.id==='r02'){
    add('容量1项，每项4字节，先看空队列',[0,0,0,0],create,'长度1是容纳一个uint32_t，不是一个字节，也不是一个指针。内核为数据存储区和管理信息分配SRAM；创建失败返回NULL，官方例程只在创建成功后创建任务和启动调度。',0,2,'CPU / 内核分配','容量1，已用0');
    add('Rx请求接收，但队列为空',[0,0,0,1],receive,'本步从两任务已启动、Rx先请求接收且Tx也进入周期等待的状态观察队列。空队列让Rx进入阻塞等待列表；函数尚未成功返回，ulReceivedValue也没有被凭空写成100。',3,1,'内核登记等待接收','等待数据');
    add('Tx到期，取变量内容准备复制',[1,0,0,0],'const unsigned long ulValueToSend = 100UL;\n'+send,'传给API的是&ulValueToSend，目的是让内核知道从哪里读数据。队列元素大小为4字节，所以读取的是变量里的数值100；不是把这个地址当消息本身保存。发送等待参数0U表示没空位就立即失败。',0,2,'Tx提供源地址','读取4字节');
    add('队列保存自己的4字节副本',[1,0,1,0],'/* 通用queue.c内部：按uxItemSize复制数据，再增加uxMessagesWaiting */','100十进制是0x00000064。在本机小端内存中，按地址递增看副本是64 00 00 00。队列已用项数由0变1；这是计数和内存拷贝，不是UART的TXDATA/RXDATA。函数最终成功返回pdPASS，原例程未保存这个返回值。',0,2,'CPU执行内核复制','64 00 00 00','data');
    add('数据就绪通知Rx，调度器才决定换谁运行',[0,0,1,0],'/* 内核将等数据的Rx移入就绪列表；抢占配置下可请求切换 */','“就绪”表示可以参与调度，还不是已经取走数据。内核管理等待/就绪列表并按优先级选择任务；通知方向是队列事件到调度器，不再复制一个新消息。',2,1,'内核事件 / 调度通知','Rx就绪','notification');
    add('Rx接收：复制到变量，再腾空队列格',[0,1,0,0],receive,'内核从队列存储区复制4字节到ulReceivedValue，把已用项数由1减到0；接收成功后变量等于100。槽位里可能还残留旧字节，但计数为0就表示空，不能凭肉眼看到旧64就当还有消息。',2,3,'Rx / 内核复制','ulReceivedValue=100','data');
    add('清自己的变量不会再删除一次队列消息',[0,1,0,0],'/* 收到100时先翻转LED并vTaskDelay(xShortBlock)，到期再翻转 */\nulReceivedValue = 0U;','消息在接收时已经消费。之后Rx把自己的变量清0，只影响自己的SRAM变量，不是第二次从队列弹出数据；Tx的源变量、副本、Rx变量是三个独立存储位置。本课放大队列，50ms间的任务切换细节见上一课r01。',3,3,'Rx任务','变量清0');
    add('回到空队列：等待方式和失败返回都要看',[0,0,0,1],receive,'再次调用时队列为空，Rx等待下一次发送。portMAX_DELAY的无限等待需要INCLUDE_vTaskSuspend=1等配置；若改成0U则无数据立即返回errQUEUE_EMPTY。发送侧若队列已满且等0U，则返回errQUEUE_FULL，不写入新项；修改例程时应检查返回值。',3,1,'Rx / 内核阻塞','等待下一项');
   }else{
    add('先确认任务、队列和tick的不同作用',[0,0,0,0],'main_blinky();\n/* mainQUEUE_SEND_FREQUENCY_MS = pdMS_TO_TICKS(1000UL) */','沿用同一个两任务、一项队列工程。本课放大时间：tick是内核记时单位，频率由FreeRTOSConfig决定，1 tick不一定是1ms；用pdMS_TO_TICKS把希望的毫秒转换成当前配置能表达的tick数。',1,1,'CPU / 内核初始化','周期1000ms');
    add('Tx只在第一次记录唤醒基准',[1,0,0,0],'xNextWakeTime = xTaskGetTickCount();','启动后高优先级Rx先因空队列阻塞，才轮到Tx。Tx把当时的tick记为基准W，这句在for循环外只执行一次；它不是每次都把计划起点重设成现在。',0,0,'Tx读取内核时间','基准W');
    add('第一目标是W加一个周期，Tx阻塞',[0,0,0,1],delay,'内核将下一目标推进到W+P，P是1000ms对应的tick数；尚未到期就把Tx放进延时列表。CPU可运行Idle或其他就绪任务，不是一直检查“过一秒了吗”的忙循环。',0,1,'Tx调用 / 内核延时列表','目标W+P');
    add('普通节拍模式下，硬件计时再通知内核',[0,0,0,1],'/* 通用移植层：节拍中断更新内核tick，检查哪些延时任务到期。 */','在普通周期tick模式下，定时资源产生节拍中断，内核累加tick并检查延时列表。到期任务进入就绪列表，再由调度器选；某个中断发生不代表用户任务已开始执行。具体节拍用SysTick还是端口定时器，按完整SDK核对。',1,1,'计时硬件 / 节拍中断','检查到期','notification');
    add('到期且被调度到，Tx才发送消息',[1,0,1,0],send,'现在选择Tx已到期并获CPU的分支，复制100到队列，唤醒Rx。到期是最早可运行条件；更高优先级任务和中断可能让实际开始稍晚，不能承诺每次绝对零抖动。',0,2,'Tx / 内核队列','100','data');
    add('高优先级Rx取得CPU，先把100读入变量',[0,1,0,0],receive,'抢占配置下Rx先取得CPU，内核将100复制到ulReceivedValue并腾空队列。此刻由Rx执行，Tx的发送调用可能尚未返回；先把取数据与后面的等待拆开。',2,3,'Rx / 内核复制','ulReceivedValue=100','data');
    add('Rx翻转LED，再进入自己的50ms等待',[1,0,0,0],pulse,'Rx核对收到100后翻转LED，再阻塞50ms。Tx此时恢复刚才未完成的发送调用；这个短延时不会把Tx的周期基准改成现在，Idle也还不能抢在就绪Tx前运行。',3,1,'Rx阻塞 / 调度回Tx','独立短延时');
    add('Tx下一目标仍按旧基准加周期',[0,0,0,1],delay,'下一目标为W+2P，不是“这轮工作结束时刻再加P”。因此处理和切换消耗的时间通常会从剩余等待中扣除，减少逐轮累积漂移。若调用时目标已过，DelayUntil可以不再阻塞；超期不是自动补救，需要记录并调整任务负载。',0,1,'Tx / 内核周期计算','目标W+2P');
    add('Rx的50ms到期后先结束LED短脉冲',[0,0,0,1],'DL_GPIO_togglePins(GPIO_LEDS_PORT, GPIO_LEDS_USER_LED_1_PIN);\nulReceivedValue = 0U;\nxQueueReceive(xQueue, &ulReceivedValue, portMAX_DELAY);','Rx被调度后翻转回LED，清自己的变量，继续等队列。它短暂运行完又阻塞，Tx也还在等下一秒；此时Idle才有较长可用时间。',3,1,'Rx结束短工作后等待','Idle可运行');
    add('tickless是有条件的省电分支',[0,0,0,1],'/* 仅在配置与移植层支持时：configUSE_TICKLESS_IDLE启用Idle省电处理 */','若配置启用且满足空闲条件，内核和移植层可把多个周期tick合并成较长等待，安排下一次唤醒；外部中断仍可提前唤醒。不是所有时钟和外设都自动停，也不是只要调用DelayUntil就进入低功耗。',1,1,'Idle / 可选tickless移植层','条件允许才睡眠');
    add('唤醒后补记经过的时间，任务从原位置继续',[0,0,0,1],'/* 通用tickless移植原理：计算实际经过的完整tick并补记，再恢复节拍 */','省掉的是不必要的周期唤醒，不是把任务周期暂停。移植层核对真正经过的时间并补记tick，内核继续检查原定目标；对应时钟是否保持、功耗下降多少，要看SDK配置和板端测量。',1,1,'内核 / 低功耗移植层','时间继续向前');
   }
  }
  return list;
 }
 return {family,supports:c=>!!family(c),events};
})();
