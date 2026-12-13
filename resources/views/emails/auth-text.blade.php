{{ $projectName }} — {{ $heading }}

@foreach ($lines as $line)
{{ $line }}

@endforeach
@if ($code)
Code : {{ $code }}

@endif
@if ($footnote)
{{ $footnote }}
@endif
