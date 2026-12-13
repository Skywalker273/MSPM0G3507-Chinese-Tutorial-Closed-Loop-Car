# ti_msp_dl_config.c 阅读对照

`ti_msp_dl_config.c` 由 SysConfig 生成，文件头写着 **DO NOT EDIT**。下面这些提示原本整行注释在生成文件里，
任何一次改 `.syscfg` 并重新生成都会把它们冲掉，所以搬到这里单独保存。

读法：左列是新文件里的真实行号，中列是那一行生成语句，右列是阅读要点。
重新生成后语句可能换位，以新的 `ti_msp_dl_config.c` 为准，本文件只当导读书用。

| 行 | 生成语句 | 阅读要点 |
|---|---|---|
| 61 | `DL_GPIO_reset(GPIOA);` | 复位GPIO寄存器；下一步仍需使能电源访问并等待启动。 |
| 62 | `DL_GPIO_reset(GPIOB);` | 复位GPIO寄存器；下一步仍需使能电源访问并等待启动。 |
| 65 | `DL_GPIO_enablePower(GPIOA);` | 开放本端口寄存器访问，按官方要求等待电源启动。 |
| 66 | `DL_GPIO_enablePower(GPIOB);` | 开放本端口寄存器访问，按官方要求等待电源启动。 |
| 77 | `DL_GPIO_initDigitalInputFeatures(GPIO_SWITCHES_USER_SWITCH_1_IOMUX,` | 开启输入通路并选择上下拉；按键电平要与实际电路对应。 |
| 85 | `DL_GPIO_initPeripheralOutputFunction(` | 把输出交给选定外设；仍需外设时钟、模式和使能。 |
| 101 | `DL_SYSCTL_setSYSOSCFreq(DL_SYSCTL_SYSOSC_FREQ_BASE);` | 设置内部系统振荡器工作点；改变后要重新核对所有外设时序。 |
