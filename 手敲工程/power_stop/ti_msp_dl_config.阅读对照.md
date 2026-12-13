# ti_msp_dl_config.c 阅读对照

`ti_msp_dl_config.c` 由 SysConfig 生成，文件头写着 **DO NOT EDIT**。下面这些提示原本整行注释在生成文件里，
任何一次改 `.syscfg` 并重新生成都会把它们冲掉，所以搬到这里单独保存。

读法：左列是新文件里的真实行号，中列是那一行生成语句，右列是阅读要点。
重新生成后语句可能换位，以新的 `ti_msp_dl_config.c` 为准，本文件只当导读书用。

| 行 | 生成语句 | 阅读要点 |
|---|---|---|
| 61 | `DL_GPIO_reset(GPIOA);` | 复位GPIO寄存器；下一步仍需使能电源访问并等待启动。 |
| 62 | `DL_GPIO_reset(GPIOB);` | 复位GPIO寄存器；下一步仍需使能电源访问并等待启动。 |
| 66 | `DL_GPIO_enablePower(GPIOA);` | 开放本端口寄存器访问，按官方要求等待电源启动。 |
| 67 | `DL_GPIO_enablePower(GPIOB);` | 开放本端口寄存器访问，按官方要求等待电源启动。 |
| 95 | `DL_GPIO_initDigitalOutput(unusedPinIndexes[i]);` | 连接GPIO复用；初值与输出使能由后续语句分别设置。 |
| 98 | `DL_GPIO_clearPins(GPIOA,` | 输出锁存写低；LED是否亮取决于板上极性。 |
| 107 | `DL_GPIO_enableOutput(GPIOA,` | 设置DOE允许驱动；确认没有并接外部推挽输出。 |
| 116 | `DL_GPIO_clearPins(GPIOB,` | 输出锁存写低；LED是否亮取决于板上极性。 |
| 124 | `DL_GPIO_enableOutput(GPIOB,` | 设置DOE允许驱动；确认没有并接外部推挽输出。 |
| 133 | `DL_GPIO_initDigitalOutput(GPIO_LEDS1_USER_LED_1_IOMUX);` | 连接GPIO复用；初值与输出使能由后续语句分别设置。 |
| 135 | `DL_GPIO_initDigitalOutput(GPIO_LEDS2_USER_LED_2_IOMUX);` | 连接GPIO复用；初值与输出使能由后续语句分别设置。 |
| 137 | `DL_GPIO_setPins(GPIO_LEDS1_PORT, GPIO_LEDS1_USER_LED_1_PIN);` | 输出锁存写高；PA0/PA1开漏脚只释放，必须有上拉。 |
| 138 | `DL_GPIO_enableOutput(GPIO_LEDS1_PORT, GPIO_LEDS1_USER_LED_1_PIN);` | 设置DOE允许驱动；确认没有并接外部推挽输出。 |
| 139 | `DL_GPIO_clearPins(GPIO_LEDS2_PORT, GPIO_LEDS2_USER_LED_2_PIN);` | 输出锁存写低；LED是否亮取决于板上极性。 |
| 140 | `DL_GPIO_enableOutput(GPIO_LEDS2_PORT, GPIO_LEDS2_USER_LED_2_PIN);` | 设置DOE允许驱动；确认没有并接外部推挽输出。 |
| 153 | `DL_SYSCTL_setSYSOSCFreq(DL_SYSCTL_SYSOSC_FREQ_BASE);` | 设置内部系统振荡器工作点；改变后要重新核对所有外设时序。 |
| 186 | `DL_TimerG_setClockConfig(TIMER_0_INST,` | 选计数时钟源、分频和预分频；先算真实计数频率。 |
| 189 | `DL_TimerG_initTimerMode(TIMER_0_INST,` | 设置计数模式和LOAD；向下计数周期一般为(LOAD+1)/计数频率。 |
| 191 | `DL_TimerG_enableInterrupt(TIMER_0_INST , DL_TIMERG_INTERRUPT_ZERO_EVENT);` | 开定时器外设侧事件中断；NVIC还需单独使能。 |
| 223 | `DL_TimerG_setClockConfig(TIMER_1_INST,` | 选计数时钟源、分频和预分频；先算真实计数频率。 |
| 226 | `DL_TimerG_initTimerMode(TIMER_1_INST,` | 设置计数模式和LOAD；向下计数周期一般为(LOAD+1)/计数频率。 |
| 228 | `DL_TimerG_enableInterrupt(TIMER_1_INST , DL_TIMERG_INTERRUPT_ZERO_EVENT);` | 开定时器外设侧事件中断；NVIC还需单独使能。 |
