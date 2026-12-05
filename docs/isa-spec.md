# Reed-8 instruction set, version 1

Reed-8 is an original teaching ISA with four 8-bit registers, separate read-only instruction memory (up to 128 words), a word-indexed PC, and 64 byte-addressable, zero-initialized data bytes. A step executes one instruction atomically. Each instruction is one 16-bit word serialized most significant byte first. Four-bit opcode fields occupy bits 15–12. Any unused bit must be zero.

| Assembly | Opcode | Remaining bits 11–0 | Effect |
| --- | --- | --- | --- |
| MOV Rd, n | 1 | dd 00 iiiiiiii | Load immediate byte |
| LOAD Rd, [address] | 2 | dd m0 aaaaaaaa | Read one byte |
| STORE [address], Rs | 3 | ss m0 aaaaaaaa | Write one byte |
| ADD Rd, Rs | 4 | dd ss 00000000 | Rd receives low byte of Rd + Rs |
| SUB Rd, Rs | 5 | dd ss 00000000 | Rd receives low byte of Rd − Rs |
| CMP Rd, Rs | 6 | dd ss 00000000 | Subtract, update flags, discard result |
| JMP label | 7 | 0000 oooooooo | Jump relative to the following instruction |
| JZ label | 8 | 0000 oooooooo | Jump when Z equals one |
| HALT | F | 000000000000 | Halt with PC pointing to this instruction |

Address mode m=0 uses the immediate byte. With m=1, bits 7–2 must be zero and bits 1–0 select a register containing the address. Both modes check the effective address against 0–63 before accessing RAM. Code cannot be read or changed through data addresses. Register IDs R0 through R3 encode as 0 through 3. Immediates accept decimal or hexadecimal values in −128 through 255. Signed displacements accept −128 through 127. Labels name instruction addresses. Assembly rejects resolved branch targets outside the program, including a label at the end. Raw words can encode such a target and fault when the branch is taken.

ADD, SUB and CMP set Z (wrapped result equals zero), N (bit 7), C (unsigned carry on addition or no borrow on subtraction) and V (exact signed result outside −128 through 127). All other instructions preserve flags. Arithmetic wraps modulo 256. Overflow is visible through V. Execution starts at PC 0 with cleared flags. A successful non-branch advances PC one word. HALT counts as an executed instruction. A fault preserves PC, registers, flags and RAM and marks the run faulted. Falling off the program faults on the next fetch. The fuel ceiling of 512 instructions stops before the next fetch. Invalid opcodes, noncanonical words, bad addresses, branch targets and fuel exhaustion are distinct diagnostics. Rewind restores versioned snapshots, including the original ready state.
