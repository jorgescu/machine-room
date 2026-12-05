; Sum the integers from 3 down to 1
MOV R0, 0
MOV R1, 3
MOV R2, 1
MOV R3, 0
again: ADD R0, R1
SUB R1, R2
CMP R1, R3
JZ done
JMP again
done: STORE [16], R0
HALT
