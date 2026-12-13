# ti_msp_dl_config.c 阅读对照

`ti_msp_dl_config.c` 由 SysConfig 生成，文件头写着 **DO NOT EDIT**。下面这些提示原本整行注释在生成文件里，
任何一次改 `.syscfg` 并重新生成都会把它们冲掉，所以搬到这里单独保存。

读法：左列是新文件里的真实行号，中列是那一行生成语句，右列是阅读要点。
重新生成后语句可能换位，以新的 `ti_msp_dl_config.c` 为准，本文件只当导读书用。

| 行 | 生成语句 | 阅读要点 |
|---|---|---|
| 60 | `DL_GPIO_reset(GPIOA);` | 复位GPIO寄存器；下一步仍需使能电源访问并等待启动。 |
| 61 | `DL_GPIO_reset(GPIOB);` | 复位GPIO寄存器；下一步仍需使能电源访问并等待启动。 |
| 64 | `DL_GPIO_enablePower(GPIOA);` | 开放本端口寄存器访问，按官方要求等待电源启动。 |
| 65 | `DL_GPIO_enablePower(GPIOB);` | 开放本端口寄存器访问，按官方要求等待电源启动。 |
| 73 | `DL_GPIO_initPeripheralOutputFunction(GPIO_PWM_0_C0_IOMUX,GPIO_PWM_0_C0_IOMUX_FUNC);` | 把输出交给选定外设；仍需外设时钟、模式和使能。 |
| 74 | `DL_GPIO_enableOutput(GPIO_PWM_0_C0_PORT, GPIO_PWM_0_C0_PIN);` | 设置DOE允许驱动；确认没有并接外部推挽输出。 |
| 75 | `DL_GPIO_initPeripheralOutputFunction(GPIO_PWM_0_C1_IOMUX,GPIO_PWM_0_C1_IOMUX_FUNC);` | 把输出交给选定外设；仍需外设时钟、模式和使能。 |
| 76 | `DL_GPIO_enableOutput(GPIO_PWM_0_C1_PORT, GPIO_PWM_0_C1_PIN);` | 设置DOE允许驱动；确认没有并接外部推挽输出。 |
| 89 | `DL_SYSCTL_setSYSOSCFreq(DL_SYSCTL_SYSOSC_FREQ_BASE);` | 设置内部系统振荡器工作点；改变后要重新核对所有外设时序。 |
| 117 | `DL_TimerG_setClockConfig(` | 选计数时钟源、分频和预分频；先算真实计数频率。 |
| 120 | `DL_TimerG_initPWMMode(` | 配置PWM事件动作；本快照边沿对齐模式将LOAD设为period-1。 |
