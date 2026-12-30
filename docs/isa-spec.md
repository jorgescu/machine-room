# Reed-8 instruction set, version 1

<!-- Generated from packages/machine-core/isa-table.ts by scripts/gen-isa-doc.mjs. Do not edit by hand. -->

Reed-8 is an original teaching ISA with four 8-bit registers, separate read-only instruction memory (up to 128 words), a word-indexed PC, and 64 byte-addressable, zero-initialized data bytes. A step executes one instruction atomically. Each instruction is one 16-bit word serialized most significant byte first. Four-bit opcode fields occupy bits 15–12. Any unused bit must be zero. Exactly 3665 of the 65,536 possible words are canonical encodings.

| Assembly | Opcode | Remaining bits 11–0 | Effect |
| --- | --- | --- | --- |
| MOV Rd, n | 1 | Rd 00 imm | Rd receives the immediate byte n. |
| LOAD Rd, [address] | 2 | Rd mode 0 operand | Rd receives the byte read from RAM. |
| STORE [address], Rs | 3 | Rs mode 0 operand | Writes one data byte to the effective address. |
| ADD Rd, Rs | 4 | Rd Rs 00000000 | Rd receives the low byte of Rd + Rs. |
| SUB Rd, Rs | 5 | Rd Rs 00000000 | Rd receives the low byte of Rd - Rs. |
| CMP Rd, Rs | 6 | Rd Rs 00000000 | None; both registers are preserved. |
| JMP label | 7 | 0000 disp | None. |
| JZ label | 8 | 0000 disp | None. |
| HALT | F | 000000000000 | None; architectural state is preserved. |

Address mode m=0 uses the immediate byte. With m=1, bits 7–2 must be zero and bits 1–0 select a register containing the address. Both modes check the effective address against 0–63 before accessing RAM. Code cannot be read or changed through data addresses. Register IDs R0 through R3 encode as 0 through 3. Immediates accept decimal or hexadecimal values in −128 through 255. Signed displacements accept −128 through 127. Labels name instruction addresses. Assembly rejects resolved branch targets outside the program, including a label at the end. Raw words can encode such a target and fault when the branch is taken.

Execution starts at PC 0 with cleared flags. A successful non-branch advances PC one word. HALT counts as an executed instruction. A fault preserves PC, registers, flags and RAM and marks the run faulted. Falling off the program faults on the next fetch. The fuel ceiling of 512 instructions stops before the next fetch. Invalid opcodes, noncanonical words, bad addresses, branch targets and fuel exhaustion are distinct diagnostics. Rewind restores versioned snapshots, including the original ready state.

## MOV — MOV Rd, n

- Opcode: 1 (bits 15–12).
- Bit layout (11–0): 11–10 Rd — Register identifier Rd (0-3); 9–8 reserved — Must be zero; 7–0 imm — Immediate byte (0-255).
- Canonical encodings: Bits 9, 8 must be zero. Total: 1024.
- Register effects: Rd receives the immediate byte n.
- Memory effects: None.
- Flags: preserved.
- Program counter: PC advances by one word.
- Validity: Bits 9-8 must be zero. Immediate accepts decimal or hexadecimal values in -128..255 at assembly time.

## LOAD — LOAD Rd, [address]

- Opcode: 2 (bits 15–12).
- Bit layout (11–0): 11–10 Rd — Register identifier Rd (0-3); 9 mode — 0 = direct, 1 = indirect; 8 reserved — Must be zero; 7–0 operand — mode 0: address byte (0-255); mode 1: bits 7-2 zero, bits 1-0 select the address register.
- Canonical encodings: Bits 8 must be zero. When mode is 1, bits 7-2 must be zero. Total: 1040.
- Register effects: Rd receives the byte read from RAM.
- Memory effects: Reads one data byte from the effective address.
- Flags: preserved.
- Program counter: PC advances by one word.
- Validity: The effective address must be 0-63 or the step faults with ADDRESS. Instruction memory cannot be read through data addresses.

## STORE — STORE [address], Rs

- Opcode: 3 (bits 15–12).
- Bit layout (11–0): 11–10 Rs — Register identifier Rs (0-3); 9 mode — 0 = direct, 1 = indirect; 8 reserved — Must be zero; 7–0 operand — mode 0: address byte (0-255); mode 1: bits 7-2 zero, bits 1-0 select the address register.
- Canonical encodings: Bits 8 must be zero. When mode is 1, bits 7-2 must be zero. Total: 1040.
- Register effects: None.
- Memory effects: Writes one data byte to the effective address.
- Flags: preserved.
- Program counter: PC advances by one word.
- Validity: The effective address must be 0-63 or the step faults with ADDRESS.

## ADD — ADD Rd, Rs

- Opcode: 4 (bits 15–12).
- Bit layout (11–0): 11–10 Rd — Register identifier Rd (0-3); 9–8 Rs — Register identifier Rs (0-3); 7–0 reserved — Must be zero.
- Canonical encodings: Bits 7, 6, 5, 4, 3, 2, 1, 0 must be zero. Total: 16.
- Register effects: Rd receives the low byte of Rd + Rs.
- Memory effects: None.
- Flags: updated. Z (wrapped result equals zero), N (bit 7 of the result), C (unsigned carry on addition / no borrow on subtraction) and V (exact signed result outside -128..127). Arithmetic wraps modulo 256. Carry means unsigned overflow (sum > 255).
- Program counter: PC advances by one word.
- Validity: Bits 7-0 must be zero.

## SUB — SUB Rd, Rs

- Opcode: 5 (bits 15–12).
- Bit layout (11–0): 11–10 Rd — Register identifier Rd (0-3); 9–8 Rs — Register identifier Rs (0-3); 7–0 reserved — Must be zero.
- Canonical encodings: Bits 7, 6, 5, 4, 3, 2, 1, 0 must be zero. Total: 16.
- Register effects: Rd receives the low byte of Rd - Rs.
- Memory effects: None.
- Flags: updated. Z (wrapped result equals zero), N (bit 7 of the result), C (unsigned carry on addition / no borrow on subtraction) and V (exact signed result outside -128..127). Arithmetic wraps modulo 256. Carry means no borrow (Rd >= Rs, unsigned).
- Program counter: PC advances by one word.
- Validity: Bits 7-0 must be zero.

## CMP — CMP Rd, Rs

- Opcode: 6 (bits 15–12).
- Bit layout (11–0): 11–10 Rd — Register identifier Rd (0-3); 9–8 Rs — Register identifier Rs (0-3); 7–0 reserved — Must be zero.
- Canonical encodings: Bits 7, 6, 5, 4, 3, 2, 1, 0 must be zero. Total: 16.
- Register effects: None; both registers are preserved.
- Memory effects: None.
- Flags: updated. Z (wrapped result equals zero), N (bit 7 of the result), C (unsigned carry on addition / no borrow on subtraction) and V (exact signed result outside -128..127). Arithmetic wraps modulo 256. The subtraction result is discarded; only the flags survive.
- Program counter: PC advances by one word.
- Validity: Bits 7-0 must be zero.

## JMP — JMP label

- Opcode: 7 (bits 15–12).
- Bit layout (11–0): 11–8 reserved — Must be zero; 7–0 disp — Signed displacement (-128..127).
- Canonical encodings: Bits 11, 10, 9, 8 must be zero. Total: 256.
- Register effects: None.
- Memory effects: None.
- Flags: preserved.
- Program counter: Unconditional: PC receives PC + 1 + disp (displacement relative to the following instruction).
- Validity: The target PC + 1 + disp must stay inside instruction memory or the step faults with BRANCH. Labels name instruction addresses; the assembler rejects resolved targets outside the program.

## JZ — JZ label

- Opcode: 8 (bits 15–12).
- Bit layout (11–0): 11–8 reserved — Must be zero; 7–0 disp — Signed displacement (-128..127).
- Canonical encodings: Bits 11, 10, 9, 8 must be zero. Total: 256.
- Register effects: None.
- Memory effects: None.
- Flags: preserved.
- Program counter: Conditional: when Z equals one, PC receives PC + 1 + disp; otherwise PC advances by one word.
- Validity: A taken branch target outside instruction memory faults with BRANCH.

## HALT — HALT

- Opcode: 15 (bits 15–12).
- Bit layout (11–0): 11–0 reserved — Must be zero.
- Canonical encodings: Bits 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0 must be zero. Total: 1.
- Register effects: None; architectural state is preserved.
- Memory effects: None.
- Flags: preserved.
- Program counter: The run stops; PC points at the HALT instruction. HALT counts as an executed instruction.
- Validity: All bits 11-0 must be zero.
