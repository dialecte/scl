### Fixed

- An extract, a copy or a placement that leaves out every input (output) of an `Inputs` (`Outputs`) no longer writes it holding only its `Private`, which the schema refuses: the wrapper and its `Private` are left out, as a delete does. One keeping an input or output of its own is written as before.
