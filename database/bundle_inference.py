"""Build the text-only CPU runtime against the Vercel Linux image."""

import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

SOURCE = (
    "https://files.pythonhosted.org/packages/source/l/llama-cpp-python/"
    "llama_cpp_python-0.3.19.tar.gz"
    "#sha256=6816e4a0a74ae9a356e7a0546e13147543f01f695c86a28d940e4b86519acf13"
)


def bundle():
    root = Path(__file__).resolve().parent
    env = dict(
        os.environ,
        CMAKE_ARGS=(
            "-DGGML_NATIVE=OFF -DGGML_OPENMP=OFF -DGGML_AVX2=ON -DGGML_FMA=ON "
            "-DGGML_BLAS=OFF -DLLAMA_CURL=OFF -DLLAMA_BUILD_EXAMPLES=OFF "
            "-DCMAKE_BUILD_TYPE=Release"
        ),
        CMAKE_BUILD_PARALLEL_LEVEL="3",
    )
    with tempfile.TemporaryDirectory() as directory:
        installer = ["uv", "pip"] if shutil.which("uv") else [sys.executable, "-m", "pip"]
        print("Building CPU runtime", sys.version, installer, shutil.which("g++"), flush=True)
        subprocess.run(
            [*installer, "install", "--no-deps", "--target", directory, SOURCE], env=env, check=True
        )
        library = Path(directory) / "llama_cpp"
        out = root / "llama_cpp"
        for path in library.rglob("*"):
            if path.is_file() and (
                path.suffix == ".py" or (path.name.endswith(".so") and "mtmd" not in path.name)
            ):
                dest = out / path.relative_to(library)
                # The loader opens libllama.so directly. Its ggml dependencies use
                # their versioned SONAMEs. Keep a single copy of each shared object.
                if path.name.startswith("libggml"):
                    dest = dest.with_name(dest.name + ".0")
                dest.parent.mkdir(exist_ok=True, parents=True)
                shutil.copyfile(path, dest)
        for license_file in Path(directory).glob("*.dist-info/**/LICENSE"):
            shutil.copyfile(license_file, out / "LICENSE")
        if not (out / "lib" / "libllama.so").exists():
            raise RuntimeError("Native inference library was not built")
        print("CPU libraries:", [p.name for p in (out / "lib").iterdir()])


if __name__ == "__main__":
    bundle()
