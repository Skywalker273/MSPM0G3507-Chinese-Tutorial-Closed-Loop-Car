/* MSPM0G3507: 128KiB Flash, 32KiB SRAM。只链接应用区，不包含NONMAIN配置。 */
ENTRY(Reset_Handler)
MEMORY { FLASH (rx) : ORIGIN = 0x00000000, LENGTH = 128K
         RAM (rwx) : ORIGIN = 0x20200000, LENGTH = 32K }
__StackTop = ORIGIN(RAM)+LENGTH(RAM);
SECTIONS {
 .isr_vector : { KEEP(*(.isr_vector)) KEEP(*(.intvecs)) } > FLASH
 .text : { *(.text*) *(.rodata*) . = ALIGN(4); } > FLASH
 .ARM.extab : { *(.ARM.extab*) } > FLASH
 .ARM.exidx : { *(.ARM.exidx*) } > FLASH
 .data : { . = ALIGN(4); __data_start__ = .; *(.data*) . = ALIGN(4); __data_end__ = .; } > RAM AT> FLASH
 __data_load__ = LOADADDR(.data);
 .ramfunc : { . = ALIGN(4); __ramfunct_start__ = .; *(.ramfunc*) . = ALIGN(4); __ramfunct_end__ = .; } > RAM AT> FLASH
 __ramfunct_load__ = LOADADDR(.ramfunc);
 .bss (NOLOAD) : { . = ALIGN(4); __bss_start__ = .; *(.bss*) *(COMMON) . = ALIGN(4); __bss_end__ = .; } > RAM
 ASSERT(__bss_end__ < __StackTop-2048,"SRAM does not leave 2KiB stack")
 /DISCARD/ : { *(.comment*) *(.note*) }
}
