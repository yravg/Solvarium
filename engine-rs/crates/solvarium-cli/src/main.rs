//! `solvarium rng <seed> [count]`: print the engine RNG sequence, one value per line.
//! The project / schedule commands arrive with the CPM port.

use std::process::ExitCode;

use solvarium_core::Mulberry32;

const USAGE: &str = "usage: solvarium rng <seed (u32)> [count (default 10)]";

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args
        .iter()
        .map(String::as_str)
        .collect::<Vec<_>>()
        .as_slice()
    {
        ["rng", seed, rest @ ..] if rest.len() <= 1 => {
            let (Ok(seed), Ok(count)) = (
                seed.parse::<u32>(),
                rest.first().map_or(Ok(10), |c| c.parse::<usize>()),
            ) else {
                eprintln!("{USAGE}");
                return ExitCode::from(2);
            };
            let mut rng = Mulberry32::new(seed);
            for _ in 0..count {
                println!("{}", rng.next_f64());
            }
            ExitCode::SUCCESS
        }
        _ => {
            eprintln!("{USAGE}");
            ExitCode::from(2)
        }
    }
}
