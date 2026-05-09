from setuptools import setup, Extension
import pybind11

ext_modules = [
    Extension(
        'nodsense_engine',
        # CHỈ ĐỂ LẠI MỖI WRAPPER.CPP Ở ĐÂY THÔI:
        sources=['wrapper.cpp'], 
        include_dirs=[pybind11.get_include()],
        language='c++',
        extra_compile_args=['-O3', '-fPIC', '-std=c++17'], 
    ),
]

setup(name='nodsense_engine', ext_modules=ext_modules)