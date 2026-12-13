# ti_msp_dl_config.c 阅读对照

`ti_msp_dl_config.c` 由 SysConfig 生成，文件头写着 **DO NOT EDIT**。下面这些提示原本整行注释在生成文件里，
任何一次改 `.syscfg` 并重新生成都会把它们冲掉，所以搬到这里单独保存。

读法：左列是新文件里的真实行号，中列是那一行生成语句，右列是阅读要点。
重新生成后语句可能换位，以新的 `ti_msp_dl_config.c` 为准，本文件只当导读书用。

| 行 | 生成语句 | 阅读要点 |
|---|---|---|
| 58 | `DL_GPIO_reset(GPIOA);` | 复位GPIO寄存器；下一步仍需使能电源访问并等待启动。 |
| 59 | `DL_GPIO_reset(GPIOB);` | 复位GPIO寄存器；下一步仍需使能电源访问并等待启动。 |
| 62 | `DL_GPIO_enablePower(GPIOA);` | 开放本端口寄存器访问，按官方要求等待电源启动。 |
| 63 | `DL_GPIO_enablePower(GPIOB);` | 开放本端口寄存器访问，按官方要求等待电源启动。 |
| 90 | `DL_GPIO_initDigitalOutput(unusedPinIndexes[i]);` | 连接GPIO复用；初值与输出使能由后续语句分别设置。 |
| 93 | `DL_GPIO_clearPins(GPIOA,` | 输出锁存写低；LED是否亮取决于板上极性。 |
| 102 | `DL_GPIO_enableOutput(GPIOA,` | 设置DOE允许驱动；确认没有并接外部推挽输出。 |
| 111 | `DL_GPIO_clearPins(GPIOB,` | 输出锁存写低；LED是否亮取决于板上极性。 |
| 119 | `DL_GPIO_enableOutput(GPIOB,` | 设置DOE允许驱动；确认没有并接外部推挽输出。 |
| 128 | `DL_GPIO_initPeripheralInputFunctionFeatures(GPIO_I2C_IOMUX_SDA,` | 连接外设输入；I2C还需HiZ/开漏配置，不能当推挽。 |
| 132 | `DL_GPIO_initPeripheralInputFunctionFeatures(GPIO_I2C_IOMUX_SCL,` | 连接外设输入；I2C还需HiZ/开漏配置，不能当推挽。 |
| 136 | `DL_GPIO_enableHiZ(GPIO_I2C_IOMUX_SDA);` | 输出逻辑高时进入高阻，和外部上拉一起形成I2C开漏。 |
| 137 | `DL_GPIO_enableHiZ(GPIO_I2C_IOMUX_SCL);` | 输出逻辑高时进入高阻，和外部上拉一起形成I2C开漏。 |
| 139 | `DL_GPIO_initDigitalOutput(GPIO_LEDS_USER_LED_1_IOMUX);` | 连接GPIO复用；初值与输出使能由后续语句分别设置。 |
| 141 | `DL_GPIO_clearPins(GPIO_LEDS_PORT, GPIO_LEDS_USER_LED_1_PIN);` | 输出锁存写低；LED是否亮取决于板上极性。 |
| 142 | `DL_GPIO_enableOutput(GPIO_LEDS_PORT, GPIO_LEDS_USER_LED_1_PIN);` | 设置DOE允许驱动；确认没有并接外部推挽输出。 |
| 155 | `DL_SYSCTL_setSYSOSCFreq(DL_SYSCTL_SYSOSC_FREQ_BASE);` | 设置内部系统振荡器工作点；改变后要重新核对所有外设时序。 |
