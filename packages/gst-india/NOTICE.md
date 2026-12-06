# Notice

Parts of this package are ported from **Free GST Billing Software** by DiceCodes
(https://github.com/IamRamgarhia/Free-GST-Billing-Software, v1.10.86), used under the MIT License:

> MIT License
>
> Copyright (c) 2026 DiceCodes (Contact@dicecodes.com)
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
> documentation files (the "Software"), to deal in the Software without restriction, including without limitation
> the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to
> permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of
> the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
> WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
> COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
> OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

Ported: GSTIN checksum and decoding, state codes (with legacy codes), union territories without a
legislature (UTGST), the even half-paisa CGST/SGST split, GST rates the portal accepts, the HSN / SAC rate
hints (checked by DiceCodes on 29 Oct 2026 against the rates in force since 22 Sep 2025), amount in words.
`@rajesh-hub/print` carries the Code 128 barcode, label sheets and the .xlsx reader from the same project.
